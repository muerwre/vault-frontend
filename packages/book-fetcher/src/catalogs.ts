import { BOOK_FETCHER_DESCRIPTORS } from '@vault/common/constants';
import type {
  BookFetcherCatalogResult,
  IBookFetcherTestResult,
} from '@vault/common/types';

import { acrossAddresses, configFor } from './across';
import { FETCHER_PLUGINS } from './fetchers';
import { createHost } from './host';
import { Limiter } from './limiter';
import { describeError, log } from './log';
import type { FetcherStore, StoredFetcher } from './store';

/**
 * What the fetcher does with its catalogs: searches the enabled ones, tests
 * one, and keeps each one's last working mirror and availability current.
 */
export class Catalogs {
  private readonly searches: Limiter;

  constructor(
    private readonly store: FetcherStore,
    private readonly timeoutMs: number,
    limits: { running: number; waiting: number } = { running: 4, waiting: 20 },
    /** A whole catalog, every mirror included, so one slow one never sinks a search. */
    private readonly catalogDeadlineMs = 60_000,
  ) {
    this.searches = new Limiter(limits.running, limits.waiting);
  }

  /** Every enabled catalog at once; one failing does not fail the rest. */
  async search(
    query: string,
    limit: number,
  ): Promise<BookFetcherCatalogResult[]> {
    return this.searches.run(() => this.searchAll(query, limit));
  }

  private searchAll(
    query: string,
    limit: number,
  ): Promise<BookFetcherCatalogResult[]> {
    return Promise.all(
      this.store.enabled().map(async (fetcher) => {
        const label = BOOK_FETCHER_DESCRIPTORS[fetcher.type].label;

        try {
          const host = createHost({
            proxyUrl: fetcher.proxy_url,
            timeoutMs: this.timeoutMs,
          });
          const { address, result } = await withDeadline(
            acrossAddresses(fetcher, (config) =>
              FETCHER_PLUGINS[fetcher.type].search(
                { title: query, limit },
                config,
                host,
              ),
            ),
            this.catalogDeadlineMs,
          );

          await this.store.rememberAddress(fetcher.type, address);
          await this.store.markAvailability(fetcher.type, true);

          return {
            fetcher: fetcher.type,
            label,
            releases: result.map((release) => ({ ...release, address })),
          };
        } catch (error) {
          // One failed search says little; the scheduled check decides
          // whether the catalog is down.
          log.error(`${fetcher.type} search failed: ${describeError(error)}`);

          const failed: BookFetcherCatalogResult = {
            fetcher: fetcher.type,
            label,
            releases: [],
            error: describeError(error),
          };

          return failed;
        }
      }),
    );
  }

  /** Tries every address; the catalog counts as available when any answers. */
  async test(fetcher: StoredFetcher): Promise<IBookFetcherTestResult> {
    let results: IBookFetcherTestResult['results'];

    try {
      const host = createHost({
        proxyUrl: fetcher.proxy_url,
        timeoutMs: this.timeoutMs,
      });
      const plugin = FETCHER_PLUGINS[fetcher.type];

      results = await Promise.all(
        fetcher.addresses.map(async (address) => {
          try {
            return {
              address,
              ...(await plugin.test(configFor(fetcher, address), host)),
            };
          } catch (error) {
            return { address, success: false, error: describeError(error) };
          }
        }),
      );
    } catch (error) {
      results = fetcher.addresses.map((address) => ({
        address,
        success: false,
        error: `proxy is unusable: ${describeError(error)}`,
      }));
    }

    const working = results.find((it) => it.success);

    await this.store.markAvailability(fetcher.type, !!working);

    if (working && !fetcher.last_working_address) {
      await this.store.rememberAddress(fetcher.type, working.address);
    }

    return { results };
  }

  /** Whether search can find anything: some enabled catalog answered last. */
  get available(): boolean {
    return this.store.enabled().some((it) => it.available !== false);
  }
}

class DeadlineError extends Error {}

const withDeadline = <T>(work: Promise<T>, ms: number): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;

  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new DeadlineError('не ответил вовремя')),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Re-tests enabled catalogs whose last check is a day old, and every hour
 * while none is available, so search comes back soon after an outage.
 */
export class AvailabilityMonitor {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  constructor(
    private readonly store: FetcherStore,
    private readonly catalogs: Catalogs,
    private readonly now = () => Date.now(),
  ) {}

  start(): void {
    void this.check();
    this.timer = setInterval(() => void this.check(), HOUR_MS);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  check(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = undefined;
    });

    return this.running;
  }

  private async run(): Promise<void> {
    const enabled = this.store.enabled();
    const allDown =
      enabled.length > 0 && enabled.every((it) => it.available === false);

    for (const fetcher of enabled) {
      const checkedAt = fetcher.checked_at ? Date.parse(fetcher.checked_at) : 0;

      if (allDown || this.now() - checkedAt >= DAY_MS) {
        await this.catalogs
          .test(fetcher)
          .catch((error) =>
            log.error(`${fetcher.type} check failed: ${describeError(error)}`),
          );
      }
    }
  }
}
