import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  ERROR_CODES,
  FILE_TYPES,
  NODE_PLACEMENT,
  NODE_TYPES,
  SHELF_SCOPES,
  UPLOAD_TARGETS,
  type ShelfScope,
} from '@vault/common/constants';
import type {
  FileMetadata,
  IShelfBook,
  IShelfBookList,
  IShelfBookPatch,
} from '@vault/common/types';
import { DataSource, IsNull, Repository } from 'typeorm';

import { File } from '../../entities/file.entity';
import { Node } from '../../entities/node.entity';
import { VaultException } from '../../globals/exceptions';
import { toWireDate } from '../../wire/serialize';
import {
  FB2_GENRE_NAMES,
  MAX_DESCRIPTION_LENGTH,
  uniqueGenres,
} from '../upload/documents/details';
import { canUseFile, type FileActor } from '../upload/file-access';
import { setFilesTarget } from '../upload/file-edits';
import { DOCUMENT_DETAILS_VERSION } from '../upload/upload.service';
import { toStoredText } from '../upload/utf8mb3';

export const SHELF_DEFAULT_LIMIT = 20;
export const SHELF_MAX_LIMIT = 100;

const TEXT_MAX_LENGTH = 255;

const GENRE_SUGGESTIONS_LIMIT = 10;
const GENRE_CACHE_MS = 60_000;

const notFound = (): VaultException =>
  new VaultException(ERROR_CODES.NodeNotFound, HttpStatus.NOT_FOUND);

const incorrect = (message: string): VaultException =>
  new VaultException(
    ERROR_CODES.IncorrectData,
    HttpStatus.BAD_REQUEST,
    message,
  );

/** Books are `document` nodes holding one document file; no feed lists them. */
@Injectable()
export class ShelfBooksService {
  private genreCache?: { at: number; genres: string[] };

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Node) private readonly nodes: Repository<Node>,
    @InjectRepository(File) private readonly files: Repository<File>,
  ) {}

  async list(
    scope: ShelfScope,
    uid: number,
    limit: number,
    offset: number,
  ): Promise<IShelfBookList> {
    const query = this.nodes
      .createQueryBuilder('node')
      .leftJoinAndSelect('node.user', 'user')
      .leftJoinAndSelect('user.photo', 'userPhoto')
      .leftJoinAndSelect('node.cover', 'cover')
      .leftJoinAndSelect('node.files', 'file')
      .where('node.type = :type AND node.deleted_at IS NULL', {
        type: NODE_TYPES.DOCUMENT,
      });

    if (scope === SHELF_SCOPES.MINE) {
      query.andWhere('node.userId = :uid', { uid });
    } else {
      query.andWhere('node.is_public = 1');
    }

    const [nodes, count] = await query
      .orderBy('node.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return {
      books: nodes.flatMap((node) => {
        const book = toShelfBook(node);
        return book ? [book] : [];
      }),
      count,
    };
  }

  /**
   * Genres matching `search`: those on shelf books first, then the standard
   * FictionBook ones. Names starting with the search come before the rest.
   */
  async suggestGenres(search: string, exclude: string[]): Promise<string[]> {
    const needle = search.trim().toLowerCase();
    const excluded = new Set(exclude.map((it) => it.trim().toLowerCase()));
    const seen = new Set<string>();
    const candidates = [
      ...(await this.shelfGenres()),
      ...FB2_GENRE_NAMES,
    ].filter((genre) => {
      const key = genre.toLowerCase();
      const fresh = !seen.has(key);
      seen.add(key);
      return fresh;
    });
    const matching = candidates.filter((genre) => {
      const lower = genre.toLowerCase();
      return !excluded.has(lower) && (!needle || lower.includes(needle));
    });

    return [
      ...matching.filter((it) => it.toLowerCase().startsWith(needle)),
      ...matching.filter((it) => !it.toLowerCase().startsWith(needle)),
    ].slice(0, GENRE_SUGGESTIONS_LIMIT);
  }

  /** Every genre on a live shelf book, most used first; cached briefly. */
  private async shelfGenres(): Promise<string[]> {
    if (this.genreCache && Date.now() - this.genreCache.at < GENRE_CACHE_MS) {
      return this.genreCache.genres;
    }

    const rows: { metadata: string | null }[] = await this.dataSource.query(
      `SELECT f.metadata FROM node n
         JOIN node_files_file nf ON nf.nodeId = n.id
         JOIN file f ON f.id = nf.fileId
       WHERE n.type = ? AND n.deleted_at IS NULL AND f.deleted_at IS NULL
         AND f.metadata LIKE '%document_genres%'`,
      [NODE_TYPES.DOCUMENT],
    );
    const counts = new Map<string, number>();

    for (const { metadata } of rows) {
      try {
        const genres = (JSON.parse(metadata ?? '{}') as FileMetadata)
          .document_genres;

        for (const genre of Array.isArray(genres) ? genres : []) {
          if (typeof genre === 'string' && genre.trim()) {
            counts.set(genre.trim(), (counts.get(genre.trim()) ?? 0) + 1);
          }
        }
      } catch {
        // A malformed row suggests nothing.
      }
    }

    const genres = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([genre]) => genre);

    this.genreCache = { at: Date.now(), genres };

    return genres;
  }

  async get(id: number): Promise<Node> {
    const node = await this.nodes.findOne({
      where: { id, type: NODE_TYPES.DOCUMENT, deletedAt: IsNull() },
      relations: { user: { photo: true }, cover: true, files: true },
    });

    if (!node) {
      throw notFound();
    }

    return node;
  }

  /** The book wrapping a document `actor` may use; one file is one book. */
  async create(
    actor: FileActor,
    fileId: number,
    isPublic: boolean,
  ): Promise<IShelfBook> {
    const file = await this.files.findOne({
      where: { id: fileId, deletedAt: IsNull() },
    });

    if (
      !file ||
      file.type !== FILE_TYPES.DOCUMENT ||
      !canUseFile(file, actor, [])
    ) {
      throw incorrect('Файл не найден');
    }

    const metadata = (file.metadata ?? {}) as FileMetadata;
    const title =
      toStoredText(metadata.document_title ?? '', TEXT_MAX_LENGTH) ||
      toStoredText(file.origName ?? '', TEXT_MAX_LENGTH) ||
      'Без названия';

    const id = await this.dataSource.transaction(async (manager) => {
      // Locks the file, so two requests cannot both wrap it.
      await manager.query('SELECT id FROM file WHERE id = ? FOR UPDATE', [
        file.id,
      ]);

      const [{ count }] = await manager.query(
        'SELECT COUNT(*) AS count FROM node_files_file WHERE fileId = ?',
        [file.id],
      );

      if (Number(count) > 0) {
        throw incorrect('Эта книга уже на полке');
      }

      const saved = await manager.save(
        manager.create(Node, {
          title,
          type: NODE_TYPES.DOCUMENT,
          blocks: [],
          filesOrder: [file.id],
          isPublic,
          // Never listed in a feed; the type alone keeps it off them.
          placement: NODE_PLACEMENT.LAB,
          isHeroic: false,
          isPinned: false,
          thumbnail: null,
          description: null,
          flow: null,
          settings: null,
          commentedAt: null,
          coverId: null,
          userId: actor.id,
        }),
      );

      await manager.query(
        'INSERT INTO node_files_file (nodeId, fileId) VALUES (?, ?)',
        [saved.id, file.id],
      );

      return saved.id;
    });

    await setFilesTarget(this.files, [file.id], UPLOAD_TARGETS.NODES);

    return this.getBook(id);
  }

  /** A book its owner may see, or anyone once it is published. */
  async getVisible(id: number, uid: number): Promise<IShelfBook> {
    const book = await this.getBook(id);

    if (!book.is_public && book.user.id !== uid) {
      throw notFound();
    }

    return book;
  }

  async getBook(id: number): Promise<IShelfBook> {
    const book = toShelfBook(await this.get(id));

    if (!book) {
      throw notFound();
    }

    return book;
  }

  async patch(
    id: number,
    actor: FileActor,
    patch: IShelfBookPatch,
  ): Promise<IShelfBook> {
    const node = await this.get(id);

    if (node.userId !== actor.id) {
      throw notFound();
    }

    const file = node.files?.find((it) => !it.deletedAt) ?? null;
    // Validated before anything is written, so a refused patch changes nothing.
    const details = detailsPatch(patch);
    const updates: Partial<Node> = {};

    if (typeof patch.title === 'string') {
      const title = toStoredText(patch.title, TEXT_MAX_LENGTH);

      if (!title) {
        throw incorrect('Укажите название');
      }

      updates.title = title;
    }

    if (typeof patch.is_public === 'boolean') {
      updates.isPublic = patch.is_public;
    }

    if (patch.cover_id === null) {
      updates.coverId = null;
    } else if (typeof patch.cover_id === 'number') {
      updates.coverId = await this.claimCover(patch.cover_id, actor, node);
    }

    if (Object.keys(updates).length > 0) {
      await this.nodes.update(node.id, updates);
    }

    if (
      updates.coverId !== undefined &&
      node.coverId &&
      node.coverId !== updates.coverId
    ) {
      await setFilesTarget(this.files, [], UPLOAD_TARGETS.NODES, [
        node.coverId,
      ]);
    }

    if (file && (updates.title !== undefined || details)) {
      const metadata: FileMetadata = {
        ...((file.metadata ?? {}) as FileMetadata),
        ...(updates.title !== undefined
          ? { document_title: updates.title }
          : {}),
        ...(details ?? {}),
      };

      await this.files.update(file.id, { metadata });
    }

    return this.getBook(node.id);
  }

  async remove(id: number, actor: FileActor): Promise<void> {
    const node = await this.get(id);

    if (node.userId !== actor.id) {
      throw notFound();
    }

    await this.nodes.update(node.id, { deletedAt: new Date() });
  }

  /** An image `actor` may use, and that is not another node's cover already. */
  private async claimCover(
    fileId: number,
    actor: FileActor,
    node: Node,
  ): Promise<number> {
    if (fileId === node.coverId) {
      return fileId;
    }

    const cover = await this.files.findOne({
      where: { id: fileId, deletedAt: IsNull() },
    });

    if (
      !cover ||
      cover.type !== FILE_TYPES.IMAGE ||
      !canUseFile(cover, actor, [])
    ) {
      throw incorrect('Обложка не найдена');
    }

    if ((await this.nodes.countBy({ coverId: fileId })) > 0) {
      throw incorrect('Эта картинка уже чья-то обложка');
    }

    await setFilesTarget(this.files, [fileId], UPLOAD_TARGETS.NODES);

    return fileId;
  }
}

/**
 * The owner's edits to what the book file says about itself, or null when the
 * patch has none. Empty values clear a field.
 */
export const detailsPatch = (patch: IShelfBookPatch): FileMetadata | null => {
  const details: FileMetadata = {};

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

  // What the owner set is final; the file is not read over it again.
  details.document_details_version = DOCUMENT_DETAILS_VERSION;

  return details;
};

/** Null for a book whose file is gone. */
export const toShelfBook = (node: Node): IShelfBook | null => {
  const file = node.files?.find((it) => !it.deletedAt) ?? null;

  if (!file) {
    return null;
  }

  const metadata = (file.metadata ?? {}) as FileMetadata;
  const customCover = node.cover && !node.cover.deletedAt ? node.cover : null;

  return {
    id: node.id,
    title: node.title,
    author: metadata.document_author ?? '',
    description: metadata.document_description ?? '',
    year: metadata.document_year ?? '',
    language: metadata.document_language ?? '',
    genres: Array.isArray(metadata.document_genres)
      ? metadata.document_genres
      : [],
    cover: customCover?.url ?? metadata.cover ?? null,
    has_custom_cover: !!customCover,
    is_public: !!node.isPublic,
    file: {
      id: file.id,
      url: file.url ?? '',
      size: Number(file.size ?? 0),
      mime: file.mime ?? '',
      metadata: metadata as Record<string, unknown>,
    },
    user: {
      id: node.user?.id ?? 0,
      username: node.user?.username ?? '',
      photo: node.user?.photo?.url ?? null,
    },
    created_at: toWireDate(node.createdAt),
  };
};
