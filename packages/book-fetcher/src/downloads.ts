import { bookReleaseKey } from '@vault/common/constants';
import type {
  BookFetcherDownloadRequest,
  BookFetcherStatus,
} from '@vault/common/types';

import { acrossAddresses, AllAddressesFailedError } from './across';
import type { BackendClient } from './backend';
import { FETCHER_PLUGINS, isShelfFormat, type Release } from './fetchers';
import { createHost, downloadCapped, DownloadTooBigError } from './host';
import { describeError, log } from './log';
import type { FetcherStore } from './store';

export interface DownloadQueueOptions {
  concurrency: number;
  timeoutMs: number;
  maxBytes: number;
  /** Pauses between attempts to hand a finished file over. */
  uploadRetryMs?: number[];
}

/** A failure the requester reads as is; `retryable` lets the backend try again later. */
class DownloadFailure extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message);
  }
}

/**
 * Downloads requested by the backend, a few at a time, kept only in memory:
 * after a restart the backend hands over what was lost.
 */
export class DownloadQueue {
  private readonly waiting: BookFetcherDownloadRequest[] = [];
  private readonly known = new Set<number>();
  private running = 0;

  constructor(
    private readonly backend: BackendClient,
    private readonly store: FetcherStore,
    private readonly options: DownloadQueueOptions,
  ) {}

  /**
   * False when the request is already under way. One still waiting takes the
   * newer release, as after its requester picked another source.
   */
  enqueue(request: BookFetcherDownloadRequest): boolean {
    if (this.known.has(request.request_id)) {
      const waiting = this.waiting.findIndex(
        (it) => it.request_id === request.request_id,
      );

      if (waiting === -1) {
        return false;
      }

      this.waiting[waiting] = request;

      return true;
    }

    this.known.add(request.request_id);
    this.waiting.push(request);
    this.pump();

    return true;
  }

  get size(): number {
    return this.known.size;
  }

  /** Resolves once nothing is queued or running. */
  async idle(): Promise<void> {
    while (this.known.size > 0) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  private pump(): void {
    while (this.running < this.options.concurrency && this.waiting.length) {
      const next = this.waiting.shift();

      if (!next) {
        return;
      }

      this.running += 1;
      void this.run(next).finally(() => {
        this.running -= 1;
        this.known.delete(next.request_id);
        this.pump();
      });
    }
  }

  private async run(request: BookFetcherDownloadRequest): Promise<void> {
    const id = request.request_id;
    const release = bookReleaseKey(request.fetcher, request.release);

    try {
      await this.report(id, { status: 'downloading', release });

      const { address, fileName, contents } = await this.download(request);

      await this.withRetries(() =>
        this.backend.upload(id, contents, { fileName, address, release }),
      );
      log.info(`request ${id}: handed over ${fileName}`);
    } catch (error) {
      const failure = asDownloadFailure(error);

      log.error(`request ${id}: ${failure.message}`);
      await this.report(id, {
        status: 'failed',
        release,
        error: failure.message,
        retryable: failure.retryable,
      }).catch((reportError) =>
        log.error(`request ${id}: not reported: ${describeError(reportError)}`),
      );
    }
  }

  private async download(request: BookFetcherDownloadRequest) {
    const plugin = FETCHER_PLUGINS[request.fetcher];
    const fetcher = this.store.get(request.fetcher);
    const stored = request.release;

    if (!plugin || !fetcher?.enabled) {
      throw new DownloadFailure('Источник отключён, выберите другой', false);
    }

    if (!isShelfFormat(stored.format)) {
      throw new DownloadFailure(
        `Формат ${stored.format} не поддерживается`,
        false,
      );
    }

    const release: Release = { ...stored, format: stored.format };
    const host = createHost({
      proxyUrl: fetcher.proxy_url,
      timeoutMs: this.options.timeoutMs,
    });

    const { address, result } = await acrossAddresses(
      fetcher,
      async (config, mirror) => {
        // Another mirror rebuilds the link from the release's id.
        const resolved = await plugin.resolveFile(
          mirror === stored.address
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
            this.options.maxBytes,
          );

          return { fileName: resolved.fileName, contents: file.contents };
        } catch (error) {
          // The same file is as big on every mirror.
          if (error instanceof DownloadTooBigError) {
            return { tooBig: true as const };
          }

          throw error;
        }
      },
      stored.address,
    );

    await this.store.rememberAddress(fetcher.type, address);

    if ('tooBig' in result) {
      throw new DownloadFailure(
        `Файл больше ${Math.round(this.options.maxBytes / 1024 / 1024)} МБ`,
        false,
      );
    }

    return { address, ...result };
  }

  private report(id: number, status: BookFetcherStatus): Promise<void> {
    return this.withRetries(() => this.backend.status(id, status));
  }

  /** The backend may be restarting; a few tries before giving up. */
  private async withRetries(call: () => Promise<void>): Promise<void> {
    const pauses = this.options.uploadRetryMs ?? [2_000, 10_000, 30_000];

    for (let attempt = 0; ; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        if (attempt >= pauses.length) {
          throw error;
        }

        await new Promise((resolve) => setTimeout(resolve, pauses[attempt]));
      }
    }
  }
}

const asDownloadFailure = (error: unknown): DownloadFailure => {
  if (error instanceof DownloadFailure) {
    return error;
  }

  if (error instanceof AllAddressesFailedError) {
    return new DownloadFailure(
      `Источник недоступен: ${error.message}`,
      error.transient,
    );
  }

  return new DownloadFailure(describeError(error), false);
};
