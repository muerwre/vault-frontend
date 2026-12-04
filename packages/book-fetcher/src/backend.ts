import { createHash } from 'crypto';

import { BOOK_FETCHER_HEADERS } from '@vault/common/constants';
import type { BookFetcherStatus } from '@vault/common/types';

export class BackendError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

/** Reports downloads back to the backend, on its internal shelf routes. */
export class BackendClient {
  constructor(
    private readonly baseUrl: string,
    private readonly key: string,
  ) {}

  status(requestId: number, status: BookFetcherStatus): Promise<void> {
    return this.call(`/internal/shelf/requests/${requestId}/status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(status),
    });
  }

  /** The downloaded bytes, as they arrived; the backend checks and stores them. */
  upload(
    requestId: number,
    contents: Buffer,
    meta: { fileName: string; address: string; release: string },
  ): Promise<void> {
    return this.call(`/internal/shelf/requests/${requestId}/file`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/octet-stream',
        [BOOK_FETCHER_HEADERS.SHA256]: createHash('sha256')
          .update(contents)
          .digest('hex'),
        [BOOK_FETCHER_HEADERS.FILE_NAME]: encodeURIComponent(meta.fileName),
        [BOOK_FETCHER_HEADERS.ADDRESS]: meta.address,
        [BOOK_FETCHER_HEADERS.RELEASE]: encodeURIComponent(meta.release),
      },
      body: contents,
      // The backend checks and stores the book before it answers.
      timeoutMs: 5 * 60_000,
    });
  }

  private async call(
    path: string,
    { timeoutMs = 60_000, ...init }: RequestInit & { timeoutMs?: number },
  ): Promise<void> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string>),
        authorization: `Bearer ${this.key}`,
      },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new BackendError(
        response.status,
        `backend answered ${response.status} to ${path}: ${(await response.text()).slice(0, 200)}`,
      );
    }
  }
}
