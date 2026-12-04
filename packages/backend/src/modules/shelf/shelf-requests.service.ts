import { createHash } from 'crypto';

import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  BOOK_FETCHER_DESCRIPTORS,
  BOOK_REQUEST_RETRY_DELAYS_MS,
  BOOK_REQUEST_STATUSES,
  bookReleaseKey,
  ERROR_CODES,
  FILE_TYPES,
  isBookFetcherType,
  SHELF_DOWNLOAD_MAX_BYTES,
  SHELF_MAX_OPEN_REQUESTS,
  UPLOAD_TARGETS,
} from '@vault/common/constants';
import type { BookFetcherStatus, IBookRequest } from '@vault/common/types';
import {
  In,
  IsNull,
  LessThan,
  LessThanOrEqual,
  Not,
  Repository,
} from 'typeorm';

import { getJwtSecret } from '../../config/env';
import { BookRequest } from '../../entities/shelf.entity';
import { User } from '../../entities/user.entity';
import { VaultException } from '../../globals/exceptions';
import { toWireDate, toWireDateOrNull } from '../../wire/serialize';
import { UploadService } from '../upload/upload.service';
import { toStoredText } from '../upload/utf8mb3';

import { BookFetcherClient } from './book-fetcher.client';
import { asDocument, DownloadedBookError } from './downloaded-book';
import { verifyRelease } from './release-token';
import { ShelfBooksService } from './shelf-books.service';

const POLL_MS = 5_000;

/**
 * Most downloads the fetcher holds at once. Kept small, so nothing waits in
 * its queue long enough to look stale here.
 */
const FETCHER_CAPACITY = 4;

/** A download the fetcher has not reported on for this long is handed over again. */
const STALE_MS = 15 * 60 * 1000;

/** Statuses a request can still be changed, retried or withdrawn in. */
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

/**
 * Download requests. The book fetcher downloads; the backend keeps the queue:
 * hands requests over fairly between users, retries network failures a few
 * times, and turns a delivered file into its requester's private book.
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
    private readonly fetcher: BookFetcherClient,
    private readonly books: ShelfBooksService,
    private readonly uploads: UploadService,
  ) {}

  onApplicationBootstrap(): void {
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
        attempts: 0,
        nextAttemptAt: null,
      }),
    );

    void this.tick();

    return toWireRequest(saved);
  }

  /** Another release for a request not yet downloading; it rejoins the queue. */
  async changeSource(
    uid: number,
    id: number,
    token: unknown,
  ): Promise<IBookRequest> {
    const claim = this.verify(uid, token);

    return this.requeue(uid, id, {
      fetcher: claim.fetcher,
      release: claim.release,
    });
  }

  /** The same release again, from a fresh round of attempts. */
  retry(uid: number, id: number): Promise<IBookRequest> {
    return this.requeue(uid, id, {});
  }

  async remove(uid: number, id: number): Promise<void> {
    await this.owned(uid, id);

    const result = await this.requests.delete({ id, status: In(EDITABLE) });

    if (!result.affected) {
      throw incorrect('Книга уже скачивается');
    }
  }

  /** The fetcher's word on a download it holds. */
  async onStatus(id: number, report: BookFetcherStatus): Promise<void> {
    const request = await this.reportedOn(id, report.release);

    if (!request) {
      return;
    }

    if (report.status === 'downloading') {
      await this.requests.update(
        { id, status: BOOK_REQUEST_STATUSES.DOWNLOADING },
        { startedAt: new Date() },
      );
      return;
    }

    await this.fail(request, String(report.error ?? ''), !!report.retryable);
  }

  /**
   * A downloaded file: checked to be a book and kept as its requester's
   * private one. A file that is not becomes the request's error.
   */
  async onFile(
    id: number,
    contents: Buffer,
    meta: { fileName: string; sha256: string | undefined; release: string },
  ): Promise<void> {
    const request = await this.reportedOn(id, meta.release);

    if (!request) {
      return;
    }

    if (meta.sha256 !== createHash('sha256').update(contents).digest('hex')) {
      // Mangled on the way; the fetcher may well get it right next time.
      await this.fail(request, 'Файл повредился при передаче', true);
      return;
    }

    // Claimed before the slow part, so a file sent twice makes one book.
    const claimed = await this.requests.update(
      { id, status: BOOK_REQUEST_STATUSES.DOWNLOADING },
      { status: BOOK_REQUEST_STATUSES.DONE },
    );

    if (!claimed.affected) {
      return;
    }

    try {
      const nodeId = await this.keep(request, meta.fileName, contents);

      await this.requests.update(id, { nodeId, error: null });
    } catch (error) {
      if (
        !(error instanceof DownloadedBookError) &&
        !(error instanceof VaultException)
      ) {
        // Our trouble, not the file's: handed back, for the fetcher to send again.
        await this.requests.update(
          { id, status: BOOK_REQUEST_STATUSES.DONE },
          { status: BOOK_REQUEST_STATUSES.DOWNLOADING },
        );
        throw error;
      }

      const message =
        error instanceof DownloadedBookError
          ? error.message
          : 'Скачанный файл не читается как книга';

      this.logger.warn(`request ${id} delivered no book: ${message}`);
      await this.requests.update(
        { id, status: BOOK_REQUEST_STATUSES.DONE },
        {
          status: BOOK_REQUEST_STATUSES.FAILED,
          startedAt: null,
          error: message,
        },
      );
    }
  }

  /**
   * The request a report is about, while it is downloading that release;
   * null for anything changed or withdrawn meanwhile.
   */
  private async reportedOn(
    id: number,
    release: string,
  ): Promise<BookRequest | null> {
    const request = await this.requests.findOne({ where: { id } });

    return request?.status === BOOK_REQUEST_STATUSES.DOWNLOADING &&
      bookReleaseKey(request.fetcher, request.release) === release
      ? request
      : null;
  }

  /** Hands what is due to the fetcher; a tick while one runs is a no-op. */
  tick(): Promise<void> {
    if (!this.current) {
      this.current = this.dispatch()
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

  private async dispatch(): Promise<void> {
    // The fetcher restarted or lost it: it goes back in line.
    await this.requests.update(
      {
        status: BOOK_REQUEST_STATUSES.DOWNLOADING,
        startedAt: LessThan(new Date(Date.now() - STALE_MS)),
      },
      { status: BOOK_REQUEST_STATUSES.PENDING, startedAt: null },
    );

    if (!this.fetcher.isConfigured) {
      return;
    }

    const held = await this.fetcher.downloads();

    if (held === null || held >= FETCHER_CAPACITY) {
      return;
    }

    for (const request of await this.due(FETCHER_CAPACITY - held)) {
      // Claimed first: a request changed or withdrawn meanwhile is skipped.
      const claimed = await this.requests.update(
        { id: request.id, status: BOOK_REQUEST_STATUSES.PENDING },
        { status: BOOK_REQUEST_STATUSES.DOWNLOADING, startedAt: new Date() },
      );

      if (!claimed.affected) {
        continue;
      }

      try {
        await this.fetcher.enqueue({
          request_id: request.id,
          fetcher: request.fetcher,
          release: request.release,
        });
      } catch (error) {
        if (
          error instanceof VaultException &&
          error.getStatus() !== HttpStatus.SERVICE_UNAVAILABLE
        ) {
          // Refused for what it is: it fails alone and the queue moves on.
          await this.fail(
            request,
            `Не удалось начать загрузку: ${error.text ?? error.message}`,
            false,
          );
          continue;
        }

        // The fetcher is away; this waits its turn and is offered again.
        await this.requests.update(
          { id: request.id, status: BOOK_REQUEST_STATUSES.DOWNLOADING },
          { status: BOOK_REQUEST_STATUSES.PENDING, startedAt: null },
        );

        return;
      }
    }
  }

  /**
   * Pending requests whose time has come, oldest first, taking turns between
   * users: one user's long list never holds up everyone else's.
   */
  private async due(limit: number): Promise<BookRequest[]> {
    const now = new Date();
    const waiting = await this.requests.find({
      where: [
        { status: BOOK_REQUEST_STATUSES.PENDING, nextAttemptAt: IsNull() },
        {
          status: BOOK_REQUEST_STATUSES.PENDING,
          nextAttemptAt: LessThanOrEqual(now),
        },
      ],
      order: { id: 'ASC' },
      take: 200,
    });
    const byUser = new Map<number, BookRequest[]>();

    for (const request of waiting) {
      byUser.set(request.userId, [
        ...(byUser.get(request.userId) ?? []),
        request,
      ]);
    }

    const turns: BookRequest[] = [];

    for (let round = 0; turns.length < limit; round += 1) {
      const taken = [...byUser.values()]
        .map((list) => list[round])
        .filter((it): it is BookRequest => !!it);

      if (taken.length === 0) {
        break;
      }

      turns.push(...taken);
    }

    return turns.slice(0, limit);
  }

  /** A network failure waits and goes again, a few times; anything else is final. */
  private async fail(
    request: BookRequest,
    message: string,
    retryable: boolean,
  ): Promise<void> {
    const delay = BOOK_REQUEST_RETRY_DELAYS_MS[request.attempts];
    const error = toStoredText(message || 'Ошибка загрузки', 2000);

    if (retryable && delay !== undefined) {
      await this.requests.update(
        { id: request.id, status: BOOK_REQUEST_STATUSES.DOWNLOADING },
        {
          status: BOOK_REQUEST_STATUSES.PENDING,
          attempts: request.attempts + 1,
          nextAttemptAt: new Date(Date.now() + delay),
          startedAt: null,
          error,
        },
      );
      return;
    }

    await this.requests.update(
      { id: request.id, status: BOOK_REQUEST_STATUSES.DOWNLOADING },
      { status: BOOK_REQUEST_STATUSES.FAILED, startedAt: null, error },
    );
  }

  private async keep(
    request: BookRequest,
    fileName: string,
    raw: Buffer,
  ): Promise<number> {
    if (raw.length > SHELF_DOWNLOAD_MAX_BYTES) {
      throw new DownloadedBookError(
        `Файл больше ${SHELF_DOWNLOAD_MAX_BYTES / 1024 / 1024} МБ`,
      );
    }

    const { name, contents } = asDocument(fileName, raw);
    const user = await this.users.findOne({ where: { id: request.userId } });

    if (!user) {
      throw new DownloadedBookError('Пользователь не найден');
    }

    const stored = await this.uploads.store(
      contents,
      name,
      'application/octet-stream',
      FILE_TYPES.DOCUMENT,
      UPLOAD_TARGETS.NODES,
      user,
    );

    return (await this.books.create(user, stored.id, false)).id;
  }

  private async requeue(
    uid: number,
    id: number,
    changes: Partial<Pick<BookRequest, 'fetcher' | 'release'>>,
  ): Promise<IBookRequest> {
    const request = await this.owned(uid, id);

    if (!(EDITABLE as string[]).includes(request.status)) {
      throw incorrect('Книга уже скачивается');
    }

    const result = await this.requests.update(
      { id, status: In(EDITABLE) },
      {
        ...changes,
        status: BOOK_REQUEST_STATUSES.PENDING,
        error: null,
        startedAt: null,
        attempts: 0,
        nextAttemptAt: null,
      },
    );

    if (!result.affected) {
      throw incorrect('Книга уже скачивается');
    }

    void this.tick();

    return toWireRequest(await this.owned(uid, id));
  }

  private verify(uid: number, token: unknown) {
    const claim = verifyRelease(token, uid, getJwtSecret());

    if (!claim || !isBookFetcherType(claim.fetcher)) {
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

const toWireRequest = (request: BookRequest): IBookRequest => {
  const release = request.release;

  return {
    id: request.id,
    query: request.query,
    status: request.status,
    error: request.error,
    release: {
      fetcher: request.fetcher,
      fetcher_label:
        BOOK_FETCHER_DESCRIPTORS[request.fetcher]?.label ?? request.fetcher,
      title: release?.bookTitle ?? release?.title ?? '',
      author: release?.author ?? null,
      format: release?.format ?? '',
      size: release?.sizeBytes ?? null,
    },
    node_id: request.nodeId,
    next_attempt_at: toWireDateOrNull(request.nextAttemptAt),
    created_at: toWireDate(request.createdAt),
    updated_at: toWireDate(request.updatedAt),
  };
};
