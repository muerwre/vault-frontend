import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  BOOK_REQUEST_STATUSES,
  documentFormatOf,
  ERROR_CODES,
  FILE_TYPES,
  SHELF_DOWNLOAD_MAX_BYTES,
  SHELF_MAX_OPEN_REQUESTS,
  UPLOAD_TARGETS,
} from '@vault/common/constants';
import type { IBookRequest } from '@vault/common/types';
import { In, Not, Repository } from 'typeorm';

import { getJwtSecret } from '../../config/env';
import { BookRequest, type StoredRelease } from '../../entities/shelf.entity';
import { User } from '../../entities/user.entity';
import { VaultException } from '../../globals/exceptions';
import { toWireDate } from '../../wire/serialize';
import { isZip, listZip, readZipEntry } from '../upload/documents/zip';
import { UploadService } from '../upload/upload.service';
import { toStoredText } from '../upload/utf8mb3';

import { downloadCapped, DownloadTooBigError } from './fetcher-host';
import { FETCHER_PLUGINS, isShelfFormat, type ShelfFormat } from './fetchers';
import { verifyRelease } from './release-token';
import { ShelfBooksService } from './shelf-books.service';
import {
  AllAddressesFailedError,
  ShelfFetchersService,
} from './shelf-fetchers.service';

const POLL_MS = 3_000;

/** Per request while downloading; the file itself may be slow to arrive. */
const DOWNLOAD_TIMEOUT_MS = 120_000;

/** Statuses a request can still be changed or withdrawn in. */
const EDITABLE = [BOOK_REQUEST_STATUSES.PENDING, BOOK_REQUEST_STATUSES.FAILED];

const OPEN = [BOOK_REQUEST_STATUSES.PENDING, BOOK_REQUEST_STATUSES.DOWNLOADING];

const notFound = (): VaultException =>
  new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);

const incorrect = (message: string): VaultException =>
  new VaultException(
    ERROR_CODES.IncorrectData,
    HttpStatus.BAD_REQUEST,
    message,
  );

/** A failure worth showing to the requester as is. */
class RequestFailure extends Error {}

/**
 * Download requests and the queue working them, one at a time. A finished
 * download becomes a private shelf book of its requester.
 */
@Injectable()
export class ShelfRequestsService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger('ShelfRequests');
  private timer?: NodeJS.Timeout;
  private current?: Promise<void>;

  constructor(
    @InjectRepository(BookRequest)
    private readonly requests: Repository<BookRequest>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly fetchers: ShelfFetchersService,
    private readonly books: ShelfBooksService,
    private readonly uploads: UploadService,
  ) {}

  /** A download cut short by a restart starts over. */
  async onApplicationBootstrap(): Promise<void> {
    await this.requests.update(
      { status: BOOK_REQUEST_STATUSES.DOWNLOADING },
      { status: BOOK_REQUEST_STATUSES.PENDING, startedAt: null },
    );

    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }

    await this.current;
  }

  async list(uid: number): Promise<IBookRequest[]> {
    const rows = await this.requests.find({
      where: { userId: uid, status: Not(BOOK_REQUEST_STATUSES.DONE) },
      order: { id: 'DESC' },
    });

    return rows.map(toWireRequest);
  }

  async create(
    uid: number,
    rawQuery: unknown,
    token: unknown,
  ): Promise<IBookRequest> {
    const claim = this.verify(uid, token);
    const query = toStoredText(
      typeof rawQuery === 'string' ? rawQuery : '',
      255,
    );

    if (!query) {
      throw incorrect('Пустой запрос');
    }

    const open = await this.requests.countBy({ userId: uid, status: In(OPEN) });

    if (open >= SHELF_MAX_OPEN_REQUESTS) {
      throw incorrect(`В очереди уже ${open} книг, дождитесь их`);
    }

    const saved = await this.requests.save(
      this.requests.create({
        userId: uid,
        query,
        status: BOOK_REQUEST_STATUSES.PENDING,
        fetcher: claim.fetcher,
        release: claim.release,
        error: null,
        nodeId: null,
        startedAt: null,
      }),
    );

    void this.tick();

    return toWireRequest(saved);
  }

  /** Another release for a request not yet downloaded; it rejoins the queue. */
  async changeSource(
    uid: number,
    id: number,
    token: unknown,
  ): Promise<IBookRequest> {
    const claim = this.verify(uid, token);
    const request = await this.owned(uid, id);

    if (!(EDITABLE as string[]).includes(request.status)) {
      throw incorrect('Книга уже скачивается');
    }

    const result = await this.requests.update(
      { id, status: In(EDITABLE) },
      {
        fetcher: claim.fetcher,
        release: claim.release,
        status: BOOK_REQUEST_STATUSES.PENDING,
        error: null,
        startedAt: null,
      },
    );

    if (!result.affected) {
      throw incorrect('Книга уже скачивается');
    }

    void this.tick();

    return toWireRequest(await this.owned(uid, id));
  }

  async remove(uid: number, id: number): Promise<void> {
    await this.owned(uid, id);

    const result = await this.requests.delete({ id, status: In(EDITABLE) });

    if (!result.affected) {
      throw incorrect('Книга уже скачивается');
    }
  }

  /** Works the queue until it is empty; a tick while one runs is a no-op. */
  tick(): Promise<void> {
    if (!this.current) {
      this.current = this.drain()
        .catch((error) =>
          this.logger.error(
            `queue stopped: ${error instanceof Error ? error.message : error}`,
          ),
        )
        .finally(() => {
          this.current = undefined;
        });
    }

    return this.current;
  }

  private async drain(): Promise<void> {
    for (;;) {
      const next = await this.requests.findOne({
        where: { status: BOOK_REQUEST_STATUSES.PENDING },
        order: { id: 'ASC' },
      });

      if (!next) {
        return;
      }

      // Claimed atomically: a request changed or withdrawn meanwhile is skipped.
      const claimed = await this.requests.update(
        { id: next.id, status: BOOK_REQUEST_STATUSES.PENDING },
        { status: BOOK_REQUEST_STATUSES.DOWNLOADING, startedAt: new Date() },
      );

      if (!claimed.affected) {
        continue;
      }

      await this.process(next);
    }
  }

  private async process(request: BookRequest): Promise<void> {
    try {
      const nodeId = await this.download(request);

      await this.requests.update(request.id, {
        status: BOOK_REQUEST_STATUSES.DONE,
        nodeId,
        error: null,
      });
    } catch (error) {
      const message = failureText(error);

      this.logger.warn(`request ${request.id} failed: ${message}`);

      // Left alone when the request was changed while downloading. Should
      // this fail too, a restart puts the request back in the queue.
      await this.requests
        .update(
          { id: request.id, status: BOOK_REQUEST_STATUSES.DOWNLOADING },
          { status: BOOK_REQUEST_STATUSES.FAILED, error: message },
        )
        .catch((failure) =>
          this.logger.error(
            `request ${request.id} not marked failed: ${failure}`,
          ),
        );
    }
  }

  private async download(request: BookRequest): Promise<number> {
    const plugin = FETCHER_PLUGINS[request.fetcher];
    const row = plugin ? await this.fetchers.get(request.fetcher) : null;

    if (!plugin || !row?.enabled) {
      throw new RequestFailure('Источник отключён, выберите другой');
    }

    const stored = request.release;

    if (!isShelfFormat(stored.format)) {
      throw new RequestFailure(`Формат ${stored.format} не поддерживается`);
    }

    const release = { ...stored, format: stored.format as ShelfFormat };

    const { result } = await this.fetchers.acrossAddresses(
      row,
      DOWNLOAD_TIMEOUT_MS,
      async (config, host, address) => {
        // Another mirror rebuilds the link from the release's id.
        const resolved = await plugin.resolveFile(
          address === stored.address
            ? release
            : { ...release, downloadUrl: null },
          config,
          host,
        );

        try {
          const file = await downloadCapped(
            host,
            resolved.url,
            resolved.headers,
            SHELF_DOWNLOAD_MAX_BYTES,
          );

          return { resolved, file, tooBig: false };
        } catch (error) {
          // The same file is as big on every mirror.
          if (error instanceof DownloadTooBigError) {
            return { resolved, file: null, tooBig: true };
          }

          throw error;
        }
      },
      stored.address,
    );

    if (result.tooBig || !result.file) {
      throw new RequestFailure(
        `Файл больше ${SHELF_DOWNLOAD_MAX_BYTES / 1024 / 1024} МБ`,
      );
    }

    const { name, contents } = asDocument(
      result.resolved.fileName,
      result.file.contents,
    );
    const user = await this.users.findOne({ where: { id: request.userId } });

    if (!user) {
      throw new RequestFailure('Пользователь не найден');
    }

    let fileId: number;

    try {
      fileId = (
        await this.uploads.store(
          contents,
          name,
          'application/octet-stream',
          FILE_TYPES.DOCUMENT,
          UPLOAD_TARGETS.NODES,
          user,
        )
      ).id;
    } catch (error) {
      if (error instanceof VaultException) {
        throw new RequestFailure('Скачанный файл не читается как книга');
      }

      throw error;
    }

    return (await this.books.create(user, fileId, false)).id;
  }

  private verify(uid: number, token: unknown) {
    const claim = verifyRelease(token, uid, getJwtSecret());

    if (!claim || !(claim.fetcher in FETCHER_PLUGINS)) {
      throw incorrect('Результат поиска устарел, поищите ещё раз');
    }

    return claim;
  }

  private async owned(uid: number, id: number): Promise<BookRequest> {
    const request = await this.requests.findOne({ where: { id, userId: uid } });

    if (!request) {
      throw notFound();
    }

    return request;
  }
}

/**
 * The bytes and a name the uploader recognises: a zip holding one book is
 * unpacked (a zipped fb2 is kept as `.fb2.zip`, which the uploader reads).
 */
export const asDocument = (
  fileName: string,
  contents: Buffer,
): { name: string; contents: Buffer } => {
  const base = fileName.replace(/(\.(fb2|epub|txt|zip))+$/i, '') || 'book';

  if (!isZip(contents)) {
    // A catalog may promise a zip and send the file itself.
    const declared = documentFormatOf(fileName.replace(/\.zip$/i, ''));

    if (!declared || declared === 'fb2.zip') {
      throw new RequestFailure('Скачанный файл не похож на книгу');
    }

    return { name: `${base}.${declared}`, contents };
  }

  const declared = documentFormatOf(fileName);

  if (declared === 'epub' || declared === 'fb2.zip') {
    return { name: fileName, contents };
  }

  const books = listZip(contents).filter((entry) => {
    const name = entry.name.split('/').pop() ?? '';
    const format = documentFormatOf(entry.name);

    // macOS adds resource forks next to every packed file.
    return (
      !entry.name.startsWith('__MACOSX/') &&
      !name.startsWith('._') &&
      format !== null &&
      format !== 'fb2.zip'
    );
  });

  if (books.length !== 1) {
    throw new RequestFailure(
      books.length === 0
        ? 'В архиве нет книги'
        : 'В архиве несколько книг, выберите другой источник',
    );
  }

  const [entry] = books;

  if (documentFormatOf(entry.name) === 'fb2') {
    return { name: `${base}.fb2.zip`, contents };
  }

  return {
    name: `${base}.${documentFormatOf(entry.name)}`,
    contents: readZipEntry(contents, entry.name),
  };
};

const failureText = (error: unknown): string => {
  if (error instanceof RequestFailure) {
    return error.message;
  }

  if (error instanceof AllAddressesFailedError) {
    return `Источник недоступен: ${error.message}`;
  }

  return error instanceof Error ? error.message : String(error);
};

const toWireRequest = (request: BookRequest): IBookRequest => {
  const release: StoredRelease = request.release;
  const plugin = FETCHER_PLUGINS[request.fetcher];

  return {
    id: request.id,
    query: request.query,
    status: request.status,
    error: request.error,
    release: {
      fetcher: request.fetcher,
      fetcher_label: plugin?.label ?? request.fetcher,
      title: release?.bookTitle ?? release?.title ?? '',
      author: release?.author ?? null,
      format: release?.format ?? '',
      size: release?.sizeBytes ?? null,
    },
    node_id: request.nodeId,
    created_at: toWireDate(request.createdAt),
    updated_at: toWireDate(request.updatedAt),
  };
};
