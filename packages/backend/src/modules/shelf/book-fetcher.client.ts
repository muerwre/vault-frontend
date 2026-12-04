import { HttpStatus, Injectable } from '@nestjs/common';
import { ERROR_CODES, type BookFetcherType } from '@vault/common/constants';
import type {
  BookFetcherDownloadRequest,
  BookFetcherHealth,
  BookFetcherSearchResponse,
  IBookFetcher,
  IBookFetcherPatch,
  IBookFetcherTestResult,
} from '@vault/common/types';

import { getBookFetcherConfig } from '../../config/env';
import { VaultException } from '../../globals/exceptions';

/** How long a health answer is trusted. */
const HEALTH_TTL_MS = 30_000;

/** Searches wait on slow catalogs; everything else should answer at once. */
const SEARCH_TIMEOUT_MS = 120_000;
const CALL_TIMEOUT_MS = 30_000;
const HEALTH_TIMEOUT_MS = 3_000;

export const unavailable = (): VaultException =>
  new VaultException(
    ERROR_CODES.EmptyRequest,
    HttpStatus.SERVICE_UNAVAILABLE,
    'Поиск книг сейчас недоступен',
  );

/**
 * The book fetcher, which owns the catalogs: their settings, searching them
 * and downloading from them. The backend only asks.
 */
@Injectable()
export class BookFetcherClient {
  private health?: { at: number; available: boolean };

  get isConfigured(): boolean {
    const { url, key } = getBookFetcherConfig();
    return !!url && !!key;
  }

  /** Whether search can find anything now; cached briefly, never throws. */
  async isAvailable(now = Date.now()): Promise<boolean> {
    if (this.health && now - this.health.at < HEALTH_TTL_MS) {
      return this.health.available;
    }

    let available = false;

    try {
      const health = await this.call<BookFetcherHealth>('GET', '/health', {
        timeoutMs: HEALTH_TIMEOUT_MS,
      });
      available = !!health.available;
    } catch {
      available = false;
    }

    this.health = { at: now, available };

    return available;
  }

  /** Downloads the fetcher holds now, or null when it does not answer. */
  async downloads(): Promise<number | null> {
    try {
      return (
        await this.call<BookFetcherHealth>('GET', '/health', {
          timeoutMs: HEALTH_TIMEOUT_MS,
        })
      ).downloads;
    } catch {
      return null;
    }
  }

  search(query: string, limit: number): Promise<BookFetcherSearchResponse> {
    return this.call('POST', '/search', {
      body: { query, limit },
      timeoutMs: SEARCH_TIMEOUT_MS,
    });
  }

  async enqueue(request: BookFetcherDownloadRequest): Promise<void> {
    await this.call('POST', '/downloads', { body: request });
  }

  async fetchers(): Promise<IBookFetcher[]> {
    return (await this.call<{ fetchers: IBookFetcher[] }>('GET', '/fetchers'))
      .fetchers;
  }

  async patchFetcher(
    type: BookFetcherType,
    patch: IBookFetcherPatch,
  ): Promise<IBookFetcher> {
    this.health = undefined;

    return (
      await this.call<{ fetcher: IBookFetcher }>('PATCH', `/fetchers/${type}`, {
        body: patch,
      })
    ).fetcher;
  }

  testFetcher(type: BookFetcherType): Promise<IBookFetcherTestResult> {
    this.health = undefined;

    return this.call('POST', `/fetchers/${type}/test`, {
      body: {},
      timeoutMs: SEARCH_TIMEOUT_MS,
    });
  }

  /**
   * A call to the fetcher. Its refusals come back as the same status with its
   * message; being unreachable is a 503.
   */
  private async call<T>(
    method: string,
    path: string,
    {
      body,
      timeoutMs = CALL_TIMEOUT_MS,
    }: { body?: unknown; timeoutMs?: number } = {},
  ): Promise<T> {
    const { url, key } = getBookFetcherConfig();

    if (!url || !key) {
      throw unavailable();
    }

    let response: Response;

    try {
      response = await fetch(`${url}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${key}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw unavailable();
    }

    const text = await response.text();
    let data: unknown = null;

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
      throw new VaultException(
        ERROR_CODES.TooManyRequests,
        HttpStatus.TOO_MANY_REQUESTS,
        'Поиск сейчас занят, попробуйте через минуту',
      );
    }

    if (response.status === HttpStatus.BAD_REQUEST) {
      throw new VaultException(
        ERROR_CODES.IncorrectData,
        HttpStatus.BAD_REQUEST,
        String((data as { error?: string })?.error ?? 'Неверный запрос'),
      );
    }

    if (!response.ok) {
      throw unavailable();
    }

    return data as T;
  }
}
