import { readFile } from 'fs/promises';

import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  documentFormatOf,
  ERROR_CODES,
  FILE_TYPES,
  NODE_TYPES,
  ROLES,
  UPLOAD_TARGETS,
} from '@vault/common/constants';
import type {
  FileMetadata,
  IDocument,
  IDocumentPatch,
} from '@vault/common/types';
import { IsNull, Repository } from 'typeorm';

import { getUploadsConfig } from '../../config/env';
import { File } from '../../entities/file.entity';
import { Node } from '../../entities/node.entity';
import type { User } from '../../entities/user.entity';
import { VaultException } from '../../globals/exceptions';
import { toWireDate } from '../../wire/serialize';
import {
  MAX_DESCRIPTION_LENGTH,
  uniqueGenres,
} from '../upload/documents/details';
import { canUseFile, type FileActor } from '../upload/file-access';
import { resolveUploadPath } from '../upload/upload.paths';
import {
  DOCUMENT_DETAILS_VERSION,
  UploadService,
} from '../upload/upload.service';
import { toStoredText } from '../upload/utf8mb3';

import { ShelfBooksService } from './shelf-books.service';

const TEXT_MAX_LENGTH = 255;

const notFound = (): VaultException =>
  new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);

const incorrect = (message: string): VaultException =>
  new VaultException(
    ERROR_CODES.IncorrectData,
    HttpStatus.BAD_REQUEST,
    message,
  );

/**
 * Documents, wherever they are attached, addressed by their file. What a
 * document says about itself lives in the file's metadata and is edited by
 * its uploader; a shelf book adds only placement, a cover and deletion.
 */
@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(File) private readonly files: Repository<File>,
    @InjectRepository(Node) private readonly nodes: Repository<Node>,
    private readonly books: ShelfBooksService,
    private readonly uploads: UploadService,
  ) {}

  private readonly shelving = new Set<string>();

  /**
   * A document the viewer may see: one a live comment holds, a published
   * shelf book, or their own. Anything else, a private or deleted shelf book
   * included, is its owner's alone.
   */
  async get(id: number, actor: FileActor): Promise<IDocument> {
    const file = await this.findFile(id);
    const shelf = await this.shelfBookOf(file.id);
    const inComment = await this.books.isInComment(file.id);
    const isOwn =
      actor.role === ROLES.ADMIN ||
      file.userId === actor.id ||
      shelf?.userId === actor.id;

    if (!isOwn && !inComment && !shelf?.isPublic) {
      throw notFound();
    }

    const copy = await this.copyOf(file.id, actor);

    return toDocument(file, shelf, actor, copy, inComment && !shelf && !copy);
  }

  /**
   * Copies a comment's document onto the viewer's shelf as a private book of
   * their own, keeping what its uploader said about it. Returns the copy.
   */
  async shelve(id: number, user: User): Promise<IDocument> {
    const key = `${user.id}:${id}`;

    // One copy at a time per member and book, so a double click takes one.
    if (this.shelving.has(key)) {
      throw incorrect('Книга уже копируется на полку');
    }

    this.shelving.add(key);

    try {
      return await this.copyToShelf(id, user);
    } finally {
      this.shelving.delete(key);
    }
  }

  private async copyToShelf(id: number, user: User): Promise<IDocument> {
    const source = await this.findFile(id);

    if (!(await this.books.isInComment(source.id))) {
      throw notFound();
    }

    if (await this.copyOf(source.id, user)) {
      throw incorrect('Эта книга уже на твоей полке');
    }

    const path = resolveUploadPath(
      getUploadsConfig().path,
      source.fullPath ?? '',
    );
    const contents = path ? await readFile(path).catch((): null => null) : null;

    if (!contents) {
      throw incorrect('Файл книги не найден');
    }

    const copy = await this.uploads.store(
      contents,
      source.origName || source.name,
      source.mime,
      FILE_TYPES.DOCUMENT,
      UPLOAD_TARGETS.NODES,
      user,
    );
    const stored = await this.files.findOneOrFail({ where: { id: copy.id } });

    await this.files.update(copy.id, {
      metadata: {
        ...((stored.metadata ?? {}) as FileMetadata),
        ...describedBy((source.metadata ?? {}) as FileMetadata),
        document_source_id: source.id,
      },
    });

    try {
      await this.books.create(user, copy.id, false);
    } catch (error) {
      // A copy no shelf book holds is nobody's.
      await this.files.update(copy.id, { deletedAt: new Date() });
      throw error;
    }

    return this.get(copy.id, user);
  }

  async patch(
    id: number,
    actor: FileActor,
    patch: IDocumentPatch,
  ): Promise<IDocument> {
    const file = await this.findFile(id);

    if (!canUseFile(file, actor, [])) {
      throw notFound();
    }

    const details = documentPatch(patch ?? {});

    if (details) {
      await this.files.update(file.id, {
        metadata: { ...((file.metadata ?? {}) as FileMetadata), ...details },
      });

      const shelf = await this.shelfBookOf(file.id);

      // The shelf lists a book under its node's title too.
      if (shelf && details.document_title) {
        await this.nodes.update(shelf.id, { title: details.document_title });
      }
    }

    return this.get(id, actor);
  }

  private async findFile(id: number): Promise<File> {
    const file = await this.files.findOne({
      where: { id, type: FILE_TYPES.DOCUMENT, deletedAt: IsNull() },
      relations: { user: { photo: true } },
    });

    if (!file) {
      throw notFound();
    }

    return file;
  }

  /** The live shelf book holding the file, if any. */
  private shelfBookOf(fileId: number): Promise<Node | null> {
    return this.nodes
      .createQueryBuilder('node')
      .innerJoin('node.files', 'file', 'file.id = :fileId', { fileId })
      .leftJoinAndSelect('node.cover', 'cover')
      .where('node.type = :type AND node.deleted_at IS NULL', {
        type: NODE_TYPES.DOCUMENT,
      })
      .orderBy('node.id', 'DESC')
      .getOne();
  }

  /** The file id of the viewer's live shelf copy of a document, if taken. */
  private async copyOf(
    sourceId: number,
    actor: FileActor,
  ): Promise<number | null> {
    const [row] = await this.files.query(
      `SELECT f.id FROM file f
         JOIN node_files_file nf ON nf.fileId = f.id
         JOIN node n ON n.id = nf.nodeId
       WHERE n.userId = ? AND n.type = ? AND n.deleted_at IS NULL
         AND f.deleted_at IS NULL
         AND JSON_VALUE(f.metadata, '$.document_source_id') = ?
       LIMIT 1`,
      [actor.id, NODE_TYPES.DOCUMENT, String(sourceId)],
    );

    return row ? Number(row.id) : null;
  }
}

/**
 * The uploader's edits to what a document says about itself, or null when the
 * patch has none. Throws before anything is written when one is invalid.
 */
export const documentPatch = (patch: IDocumentPatch): FileMetadata | null => {
  const details: FileMetadata = {};

  if (typeof patch.title === 'string') {
    const title = toStoredText(patch.title, TEXT_MAX_LENGTH);

    if (!title) {
      throw incorrect('Укажите название');
    }

    details.document_title = title;
  }

  if (typeof patch.author === 'string') {
    details.document_author = toStoredText(patch.author, TEXT_MAX_LENGTH);
  }

  if (typeof patch.description === 'string') {
    details.document_description = toStoredText(
      patch.description,
      MAX_DESCRIPTION_LENGTH,
    );
  }

  if (typeof patch.year === 'string') {
    const year = patch.year.trim();

    if (year && !/^\d{1,4}$/.test(year)) {
      throw incorrect('Год — это до четырёх цифр');
    }

    details.document_year = year;
  }

  if (typeof patch.language === 'string') {
    details.document_language = toStoredText(patch.language, 8).toLowerCase();
  }

  if (Array.isArray(patch.genres)) {
    details.document_genres = uniqueGenres(
      patch.genres
        .filter((genre): genre is string => typeof genre === 'string')
        .map((genre) => toStoredText(genre, 64)),
    );
  }

  if (Object.keys(details).length === 0) {
    return null;
  }

  // What the uploader set is final; the file is not read over it again.
  details.document_details_version = DOCUMENT_DETAILS_VERSION;

  return details;
};

/** What an uploader said about a document, as a copy keeps it. */
const describedBy = (metadata: FileMetadata): FileMetadata =>
  Object.fromEntries(
    (
      [
        'document_title',
        'document_author',
        'document_description',
        'document_year',
        'document_language',
        'document_genres',
        'document_details_version',
      ] as const
    )
      .filter((key) => metadata[key] !== undefined)
      .map((key) => [key, metadata[key]]),
  ) as FileMetadata;

const toDocument = (
  file: File,
  shelf: Node | null,
  actor: FileActor,
  shelfCopyId: number | null,
  canShelve: boolean,
): IDocument => {
  const metadata = (file.metadata ?? {}) as FileMetadata;
  const customCover =
    shelf?.cover && !shelf.cover.deletedAt ? shelf.cover : null;

  return {
    id: file.id,
    title:
      metadata.document_title ||
      shelf?.title ||
      (file.origName ?? '').replace(/(\.(fb2|epub|txt|zip))+$/i, '') ||
      'Без названия',
    author: metadata.document_author ?? '',
    description: metadata.document_description ?? '',
    year: metadata.document_year ?? '',
    language: metadata.document_language ?? '',
    genres: Array.isArray(metadata.document_genres)
      ? metadata.document_genres
      : [],
    cover: customCover?.url ?? metadata.cover ?? null,
    format: metadata.document_format ?? documentFormatOf(file.url ?? '') ?? '',
    size: Number(file.size ?? 0),
    url: file.url ?? '',
    user: {
      id: file.user?.id ?? 0,
      username: file.user?.username ?? '',
      photo: file.user?.photo?.url ?? null,
    },
    can_edit: canUseFile(file, actor, []),
    shelf: shelf
      ? {
          book_id: shelf.id,
          is_public: !!shelf.isPublic,
          has_custom_cover: !!customCover,
          is_owner: shelf.userId === actor.id,
        }
      : null,
    shelf_copy_id: shelfCopyId,
    can_shelve: canShelve,
    created_at: toWireDate(file.createdAt),
  };
};
