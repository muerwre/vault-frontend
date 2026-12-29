import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { dirname, join } from 'path';

import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DOCUMENT_MIMES,
  documentFormatOf,
  ERROR_CODES,
  FILE_TYPES,
  type FileType,
  type UploadTarget,
} from '@vault/common/constants';
import type { FileMetadata } from '@vault/common/types';
import { parseBuffer } from 'music-metadata';
import { Repository } from 'typeorm';

import { getUploadsConfig } from '../../config/env';
import { File } from '../../entities/file.entity';
import type { User } from '../../entities/user.entity';
import { VaultException } from '../../globals/exceptions';
import { toWireShallowFile, type WireShallowFile } from '../../wire/serialize';

import {
  InvalidDocumentError,
  parseDocumentIsolated,
  type ParsedDocument,
} from './documents';
import { openRaster } from './raster';
import {
  documentCoverPath,
  documentCoverUrl,
  generateUploadName,
  isMimeAllowedForType,
  needsScaling,
  remoteFileName,
  resolveUploadPath,
  storagePathOf,
} from './upload.paths';
import { toStoredText } from './utf8mb3';

/** Longest stored document title or author, in characters. */
const DOCUMENT_TEXT_MAX_LENGTH = 255;

/** Longest side of a stored document cover. */
const DOCUMENT_COVER_MAX_SIZE = 1200;

@Injectable()
export class UploadService {
  private readonly logger = new Logger('Upload');

  constructor(
    @InjectRepository(File) private readonly files: Repository<File>,
  ) {}

  get maxSizeBytes(): number {
    return getUploadsConfig().maxSizeMb * 1024 * 1024;
  }

  /**
   * Writes the file to disk and records it.
   *
   * `target` is validated but **not stored**: a fresh upload has no target until
   * a node or comment claims it. That is what lets orphaned uploads be
   * identified later.
   *
   * A document is verified before anything is written, and is recorded with the
   * mime of its format rather than the one the client sent.
   *
   * Once `signal` aborts, the upload is refused and leaves neither a file nor a
   * row: nobody learned its id, so nothing can refer to it.
   */
  async store(
    contents: Buffer,
    originalName: string,
    mime: string,
    fileType: FileType,
    _target: UploadTarget,
    user: User,
    signal?: AbortSignal,
  ): Promise<WireShallowFile> {
    const document =
      fileType === FILE_TYPES.DOCUMENT
        ? await this.readDocument(contents, originalName)
        : null;

    this.refuseCancelled(signal);

    const { path: root } = getUploadsConfig();
    const generated = generateUploadName(originalName, fileType);
    const directory = join(root, generated.path);
    const stored = join(directory, generated.name);

    await mkdir(directory, { recursive: true });
    await writeFile(stored, contents);

    let saved: File;

    try {
      const metadata = document
        ? this.documentMetadata(document)
        : await this.extractMetadata(contents, mime, fileType, originalName);

      this.refuseCancelled(signal);

      saved = await this.files.save(
        this.files.create({
          name: generated.name,
          origName: originalName,
          path: generated.path,
          fullPath: generated.fullPath,
          url: generated.url,
          size: contents.length,
          type: fileType,
          mime: document ? DOCUMENT_MIMES[document.format] : mime,
          metadata,
          userId: user.id,
        }),
      );
    } catch (error) {
      // A file with no row is unreachable; leave nothing behind.
      await unlink(stored).catch((): void => undefined);
      throw error;
    }

    if (document?.cover) {
      await this.storeDocumentCover(saved, document.cover);
    }

    await this.maybeWriteWebp(
      contents,
      mime,
      fileType,
      directory,
      generated.name,
    );

    if (signal?.aborted) {
      await this.discard(saved, stored);
      this.refuseCancelled(signal);
    }

    return toWireShallowFile(saved) as WireShallowFile;
  }

  private refuseCancelled(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new VaultException(
        ERROR_CODES.IncorrectData,
        HttpStatus.BAD_REQUEST,
        'Загрузка отменена',
      );
    }
  }

  /** Removes a file nobody refers to yet, with everything made from it. */
  private async discard(file: File, stored: string): Promise<void> {
    await this.files.delete(file.id);

    const cover = join(getUploadsConfig().path, documentCoverPath(file.id));

    await Promise.all(
      [stored, `${stored}.webp`, cover].map((path) =>
        unlink(path).catch((): void => undefined),
      ),
    );
  }

  /**
   * Fetches a remote file and stores it as if it had been uploaded — used to
   * adopt an OAuth provider's avatar.
   *
   * Returns null when the fetch fails or the response is not the expected kind
   * of file, so a caller can treat it as optional.
   */
  async storeRemote(
    url: string,
    target: UploadTarget,
    fileType: FileType,
    user: User,
  ): Promise<WireShallowFile | null> {
    const response = await fetch(url);

    if (!response.ok) {
      this.logger.warn(`remote fetch failed for ${url}: ${response.status}`);
      return null;
    }

    const mime = (response.headers.get('content-type') ?? '').split(';')[0];

    if (!isMimeAllowedForType(fileType, mime)) {
      this.logger.warn(
        `remote file ${url} is ${mime || 'untyped'}, not ${fileType}`,
      );
      return null;
    }

    // Checked before reading the body, so an oversized remote file cannot be
    // buffered into memory first.
    const declared = Number(response.headers.get('content-length') ?? '');

    if (Number.isFinite(declared) && declared > this.maxSizeBytes) {
      this.logger.warn(`remote file ${url} is too big`);
      return null;
    }

    const contents = Buffer.from(await response.arrayBuffer());

    if (contents.length > this.maxSizeBytes) {
      this.logger.warn(`remote file ${url} is too big`);
      return null;
    }

    return this.store(
      contents,
      remoteFileName(url, mime),
      mime,
      fileType,
      target,
      user,
    );
  }

  /** Parses a document, refusing the upload when it is not a readable one. */
  private async readDocument(
    contents: Buffer,
    originalName: string,
  ): Promise<ParsedDocument> {
    const format = documentFormatOf(originalName);

    try {
      if (!format) {
        throw new InvalidDocumentError('unknown document extension');
      }

      return await parseDocumentIsolated(contents, format);
    } catch (error) {
      this.logger.warn(
        `rejected document ${originalName}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      throw new VaultException(
        ERROR_CODES.InvalidDocument,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** Title, authors and format. Either text is empty when the document names none. */
  private documentMetadata(document: ParsedDocument): FileMetadata {
    return {
      document_format: document.format,
      document_title: toStoredText(document.title, DOCUMENT_TEXT_MAX_LENGTH),
      document_author: toStoredText(document.author, DOCUMENT_TEXT_MAX_LENGTH),
    };
  }

  /**
   * Re-encodes a document's embedded cover as a JPEG at
   * {@link documentCoverPath}, so it is served and scaled like any uploaded
   * image, and records it in the file's metadata. Named by the file's id, so it
   * is written only once the row exists. Best-effort: a cover that cannot be
   * decoded or written is left out.
   */
  private async storeDocumentCover(file: File, raw: Buffer): Promise<void> {
    try {
      const cover = await (
        await openRaster(raw, { failOn: 'none', autoOrient: true })
      )
        .resize(DOCUMENT_COVER_MAX_SIZE, DOCUMENT_COVER_MAX_SIZE, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .flatten({ background: '#ffffff' })
        .jpeg({ quality: 85 })
        .toBuffer({ resolveWithObject: true });

      const absolute = join(
        getUploadsConfig().path,
        documentCoverPath(file.id),
      );

      await mkdir(dirname(absolute), { recursive: true });
      await writeFile(absolute, cover.data);

      const metadata: FileMetadata = {
        ...(file.metadata ?? {}),
        cover: documentCoverUrl(file.id),
        width: cover.info.width,
        height: cover.info.height,
        dominant_color: await this.dominantColor(cover.data),
      };

      await this.files.update(file.id, { metadata });
      file.metadata = metadata;
    } catch (error) {
      this.logger.warn(
        `could not store the cover of file ${file.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Image dimensions and dominant colour, or audio duration and ID3 tags.
   * Extraction failures degrade to empty metadata rather than failing the upload.
   */
  private async extractMetadata(
    contents: Buffer,
    mime: string,
    fileType: FileType,
    originalName: string,
  ): Promise<FileMetadata> {
    try {
      if (fileType === FILE_TYPES.IMAGE) {
        return needsScaling(mime)
          ? await this.imageMetadata(contents)
          : // SVG has no raster dimensions to read.
            {};
      }

      return await this.audioMetadata(contents, originalName, mime);
    } catch (error) {
      this.logger.warn(
        `could not read metadata for ${originalName}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );

      return {};
    }
  }

  /**
   * Fills in image metadata that older uploads lack, reading the file from
   * disk, and saves it. An image needs it when it has no dimensions or no
   * dominant colour; clients size layouts and placeholders from both. Files
   * are updated in place. Best-effort: a missing or unreadable file is left
   * as it is. Returns how many were filled.
   */
  async backfillImageMetadata(files: File[]): Promise<number> {
    const { path: root } = getUploadsConfig();
    let filled = 0;

    for (const file of files) {
      const metadata = file.metadata ?? {};
      const incomplete =
        (!metadata.width && !metadata.height) || !metadata.dominant_color;

      if (
        file.type !== FILE_TYPES.IMAGE ||
        !incomplete ||
        !needsScaling(file.mime ?? '')
      ) {
        continue;
      }

      const relative = storagePathOf(file.url);
      const absolute = relative ? resolveUploadPath(root, relative) : null;

      if (!absolute) {
        continue;
      }

      try {
        const complete = {
          ...metadata,
          ...(await this.imageMetadata(await readFile(absolute))),
        };

        await this.files.update(file.id, { metadata: complete });
        file.metadata = complete;
        filled += 1;
      } catch {
        // Missing on disk or undecodable: leave the stored metadata alone.
      }
    }

    return filled;
  }

  private async imageMetadata(contents: Buffer): Promise<FileMetadata> {
    const image = await openRaster(contents, { failOn: 'none' });
    const { width, height, orientation } = await image.metadata();

    /**
     * Stored dimensions are the **displayed** ones. EXIF orientations 5-8 turn
     * the image on its side, so the stored width and height are swapped
     * relative to what a viewer sees — and clients size their layout from
     * these, which would leave every rotated photo in a wrongly-shaped box.
     */
    const turned = (orientation ?? 1) >= 5;

    return {
      width: (turned ? height : width) ?? 0,
      height: (turned ? width : height) ?? 0,
      dominant_color: await this.dominantColor(contents),
    };
  }

  /** Averages the image down to a single pixel and renders it as `#rrggbb`. */
  private async dominantColor(contents: Buffer): Promise<string> {
    try {
      const { data } = await (
        await openRaster(contents, { failOn: 'none' })
      )
        .resize(1, 1, { fit: 'cover' })
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const hex = [data[0], data[1], data[2]]
        .map((channel) => channel.toString(16).padStart(2, '0'))
        .join('');

      return `#${hex.toUpperCase()}`;
    } catch {
      return '';
    }
  }

  private async audioMetadata(
    contents: Buffer,
    originalName: string,
    mime: string,
  ): Promise<FileMetadata> {
    // The type and name pick the parser directly. Left to sniff the content,
    // the library gives up on files with anything before the first frame.
    const parsed = await parseBuffer(contents, {
      mimeType: mime,
      path: originalName,
    });

    const id3title = parsed.common.title ?? '';
    const id3artist = parsed.common.artist ?? '';

    return {
      // Whole seconds, cut rather than rounded, as stored rows were.
      duration: Math.floor(parsed.format.duration ?? 0),
      // Untagged files fall back to their name, so the player shows something.
      id3title: id3title || (id3artist ? '' : originalName),
      id3artist,
      // `title` is left unset: it is the name a user may type in the editor, and
      // clients show it in place of "<artist> - <title>" whenever it is set.
    };
  }

  /**
   * Optional companion WebP alongside the original. Best-effort: a failure is
   * logged and ignored, since the original is already stored.
   */
  private async maybeWriteWebp(
    contents: Buffer,
    mime: string,
    fileType: FileType,
    directory: string,
    name: string,
  ): Promise<void> {
    if (
      !getUploadsConfig().outputWebp ||
      fileType !== FILE_TYPES.IMAGE ||
      !needsScaling(mime)
    ) {
      return;
    }

    try {
      // Re-encoding drops the EXIF orientation, so rotate before it is lost.
      const webp = await (
        await openRaster(contents, { failOn: 'none', autoOrient: true })
      )
        .webp()
        .toBuffer();

      await mkdir(dirname(join(directory, name)), { recursive: true });
      await writeFile(join(directory, `${name}.webp`), webp);
    } catch (error) {
      this.logger.warn(
        `could not write webp for ${name}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
