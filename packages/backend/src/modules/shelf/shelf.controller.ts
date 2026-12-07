import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ERROR_CODES,
  isBookFetcherType,
  isShelfLanguage,
  SHELF_SEARCH_MIN_LENGTH,
} from '@vault/common/constants';
import type { IBookSearchResult } from '@vault/common/types';
import type { Response } from 'express';

import { getJwtSecret } from '../../config/env';
import { VaultException } from '../../globals/exceptions';
import { RateLimiter } from '../../globals/rate-limiter';
import { MembersOnlyGuard, Uid } from '../auth/auth.guards';

import { BusyError } from './limiter';
import { verifyRelease } from './release-token';
import { ShelfService } from './shelf.service';

const SEARCHES_PER_HOUR = 20;
const DOWNLOADS_PER_HOUR = 30;
const HOUR_MS = 60 * 60 * 1000;

const busy = (): VaultException =>
  new VaultException(
    ERROR_CODES.TooManyRequests,
    HttpStatus.TOO_MANY_REQUESTS,
    'Сейчас занято, попробуйте через минуту',
  );

/** Runs `work`, turning a full line into a 429 the member can read. */
const unlessBusy = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    throw error instanceof BusyError ? busy() : error;
  }
};

/**
 * Book search for members: the catalogs are searched here, and a picked file
 * is fetched here and handed over, for members who cannot reach them.
 */
@Controller('shelf')
@UseGuards(MembersOnlyGuard)
export class ShelfController {
  /** One search at a time per member: each fans out to every catalog. */
  private readonly searching = new Set<number>();
  private readonly searchesPerUser = new RateLimiter(
    SEARCHES_PER_HOUR,
    HOUR_MS,
  );
  private readonly downloadsPerUser = new RateLimiter(
    DOWNLOADS_PER_HOUR,
    HOUR_MS,
  );

  constructor(private readonly shelf: ShelfService) {}

  /** Members who never turned the shelf on get the 404 guests do. */
  private async ensureEnabled(uid: number): Promise<void> {
    if (!(await this.shelf.isEnabledFor(uid))) {
      throw new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);
    }
  }

  @Get('search')
  async search(
    @Uid() uid: number,
    @Query('q') raw?: unknown,
    @Query('lang') rawLanguage?: string,
  ): Promise<IBookSearchResult> {
    if (raw !== undefined && typeof raw !== 'string') {
      throw new VaultException(ERROR_CODES.IncorrectData);
    }

    await this.ensureEnabled(uid);

    const query = (typeof raw === 'string' ? raw : '').trim().slice(0, 255);
    const key = String(uid);

    if (query.length < SHELF_SEARCH_MIN_LENGTH) {
      throw new VaultException(ERROR_CODES.IncorrectData);
    }

    if (rawLanguage !== undefined && !isShelfLanguage(rawLanguage)) {
      throw new VaultException(ERROR_CODES.IncorrectData);
    }

    const language = isShelfLanguage(rawLanguage) ? rawLanguage : undefined;

    if (this.searching.has(uid)) {
      throw new VaultException(
        ERROR_CODES.TooManyRequests,
        HttpStatus.TOO_MANY_REQUESTS,
        'Дождитесь предыдущего поиска',
      );
    }

    if (this.searchesPerUser.isLimited(key)) {
      throw new VaultException(
        ERROR_CODES.TooManyRequests,
        HttpStatus.TOO_MANY_REQUESTS,
        'Слишком много поисков, попробуйте через час',
      );
    }

    this.searching.add(uid);

    try {
      const result = await unlessBusy(() =>
        this.shelf.search(query, uid, getJwtSecret(), language),
      );

      // Only answered searches count against the limit.
      this.searchesPerUser.hit(key);

      return result;
    } finally {
      this.searching.delete(uid);
    }
  }

  /** The file a search result names, as an attachment; nothing is kept. */
  @Post('download')
  @HttpCode(HttpStatus.OK)
  async download(
    @Uid() uid: number,
    @Body() body: { token?: unknown },
    @Res() response: Response,
  ): Promise<void> {
    await this.ensureEnabled(uid);

    const claim = verifyRelease(body?.token, uid, getJwtSecret());

    if (!claim || !isBookFetcherType(claim.fetcher)) {
      throw new VaultException(
        ERROR_CODES.IncorrectData,
        HttpStatus.BAD_REQUEST,
        'Результат поиска устарел, поищите ещё раз',
      );
    }

    if (!this.downloadsPerUser.take(String(uid))) {
      throw new VaultException(
        ERROR_CODES.TooManyRequests,
        HttpStatus.TOO_MANY_REQUESTS,
        'Слишком много скачиваний, попробуйте через час',
      );
    }

    const book = await unlessBusy(() => this.shelf.download(claim));

    response.setHeader('content-type', book.contentType);
    response.setHeader('content-length', String(book.contents.length));
    response.setHeader(
      'content-disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(book.fileName)}`,
    );
    response.end(book.contents);
  }
}
