import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  BOOK_FETCHER_DESCRIPTORS,
  defaultFetcherSettings,
  ERROR_CODES,
  isShelfFormat,
  resolveUserPreferences,
  SHELF_DOWNLOAD_MAX_BYTES,
  type BookFetcherType,
  type ShelfLanguage,
} from '@vault/common/constants';
import type {
  IBookFetcher,
  IBookFetcherPatch,
  IBookFetcherTestResult,
  IBookRelease,
  IBookSearchResult,
  StoredRelease,
} from '@vault/common/types';
import { normaliseAddress, parseProxyUrl } from '@vault/common/utils';
import { Repository } from 'typeorm';

import { BookFetcher } from '../../entities/book-fetcher.entity';
import { UserProfile } from '../../entities/user-profile.entity';
import { VaultException } from '../../globals/exceptions';

import { acrossAddresses, configFor } from './across';
import { FETCHER_PLUGINS, type Release } from './fetchers';
import { createHost, downloadCapped, DownloadTooBigError } from './host';
import { Limiter } from './limiter';
import { signRelease, type ReleaseClaim } from './release-token';

/** Per request to a catalog while searching; some answer in half a minute. */
const SEARCH_REQUEST_TIMEOUT_MS = 45_000;

/** A whole catalog, every mirror included, so one slow one never sinks a search. */
const CATALOG_DEADLINE_MS = 60_000;

/** Per request while downloading; files arrive slowly. */
const DOWNLOAD_TIMEOUT_MS = 120_000;

/** A whole download, every mirror included, so a dead catalog frees its slot. */
const DOWNLOAD_DEADLINE_MS = 180_000;

/** Proxy urls and credentials are kept in varchar(512) columns. */
const MAX_SETTING_LENGTH = 512;

/** Results asked of each catalog. */
const SEARCH_LIMIT = 30;

/** The last working mirror is kept in a varchar(255). */
const MAX_ADDRESS_LENGTH = 255;

/** Catalogs that work without setup start enabled. */
const ENABLED_BY_DEFAULT: Partial<Record<BookFetcherType, boolean>> = {
  'inpx-web': true,
};

export interface DownloadedBook {
  fileName: string;
  contentType: string;
  contents: Buffer;
}

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const invalid = (message: string): VaultException =>
  new VaultException(
    ERROR_CODES.IncorrectData,
    HttpStatus.BAD_REQUEST,
    message,
  );

/** A release's language as a two-letter code, whatever case or form the catalog used. */
const languageOf = (release: { language?: string | null }): string =>
  (release.language ?? '').trim().toLowerCase().slice(0, 2);

/** A catalog's download link, when it is one a browser may follow. */
const directLink = (url: string | null | undefined): string | null => {
  if (!url) {
    return null;
  }

  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
};

/**
 * Runs `work` until `ms` pass, then aborts the requests it started, so a
 * slow catalog stops costing anything once its answer no longer counts.
 */
const MASK = '***';

/** A proxy url with its password hidden, as the admin page may show it. */
export const maskProxy = (url: string): string => {
  try {
    const parsed = new URL(url);

    if (!parsed.password) {
      return url;
    }

    parsed.password = MASK;
    return parsed.href.replace(/\/$/, url.endsWith('/') ? '/' : '');
  } catch {
    return url;
  }
};

/** A proxy url as sent back by the admin page, with a masked password put back. */
export const unmaskProxy = (sent: string, stored: string): string => {
  try {
    const next = new URL(sent);

    if (decodeURIComponent(next.password) !== MASK) {
      return sent;
    }

    next.password = new URL(stored).password;
    return next.href.replace(/\/$/, sent.endsWith('/') ? '/' : '');
  } catch {
    return sent;
  }
};

const withDeadline = async <T>(
  ms: number,
  work: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      work(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('не ответил вовремя'));
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * The shelf's catalogs: their settings, searching the enabled ones, and
 * fetching a file through a catalog's proxy for a member who has none.
 * Catalogs without a proxy hand out direct links instead. Nothing found or
 * downloaded is kept.
 */
@Injectable()
export class ShelfService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Shelf');

  /** Searches fan out to every catalog, so only a few run at once. */
  private readonly searches = new Limiter(4, 20);

  /** Downloads hold a whole file in memory, so only a few run at once. */
  private readonly downloads = new Limiter(3, 10);

  constructor(
    @InjectRepository(BookFetcher)
    private readonly fetchers: Repository<BookFetcher>,
    @InjectRepository(UserProfile)
    private readonly profiles: Repository<UserProfile>,
  ) {}

  /** Whether the user turned the shelf on; it is theirs to opt into. */
  async isEnabledFor(uid: number): Promise<boolean> {
    const profile = await this.profiles.findOne({ where: { userId: uid } });

    return resolveUserPreferences(profile?.settings?.preferences).shelf;
  }

  /** Every known catalog has a row, filled from its defaults. */
  async onApplicationBootstrap(): Promise<void> {
    await this.ensureRows();
  }

  async ensureRows(): Promise<void> {
    const existing = new Set(
      (await this.fetchers.find({ select: { type: true } })).map(
        (it) => it.type,
      ),
    );

    for (const descriptor of Object.values(BOOK_FETCHER_DESCRIPTORS)) {
      if (existing.has(descriptor.type)) {
        continue;
      }

      await this.fetchers
        .insert({
          type: descriptor.type,
          enabled: ENABLED_BY_DEFAULT[descriptor.type] ?? false,
          addresses: [...descriptor.defaultAddresses],
          lastWorkingAddress: null,
          proxyUrl: '',
          credential: null,
          settings: defaultFetcherSettings(descriptor.type),
        })
        .catch((error: { code?: string }) => {
          // Another instance booting at the same time already made it.
          if (error?.code !== 'ER_DUP_ENTRY') {
            this.logger.error(
              `${descriptor.type}: cannot seed settings: ${errorText(error)}`,
            );
          }
        });
    }
  }

  async list(): Promise<IBookFetcher[]> {
    await this.ensureRows();

    const rows = await this.fetchers.find();

    return Object.values(BOOK_FETCHER_DESCRIPTORS).flatMap((descriptor) => {
      const row = rows.find((it) => it.type === descriptor.type);
      return row ? [toWireFetcher(row)] : [];
    });
  }

  async patch(
    type: BookFetcherType,
    patch: IBookFetcherPatch,
  ): Promise<IBookFetcher> {
    const descriptor = BOOK_FETCHER_DESCRIPTORS[type];
    const row = await this.get(type);

    if (typeof patch.enabled === 'boolean') {
      row.enabled = patch.enabled;
    }

    if (Array.isArray(patch.addresses)) {
      const addresses = [
        ...new Set(
          patch.addresses
            .filter((it): it is string => typeof it === 'string' && !!it.trim())
            .map((it) => {
              const normalised = normaliseAddress(it);

              if (!normalised) {
                throw invalid(`Неверный адрес: ${it}`);
              }

              // Catalog paths are built from the root, so a path would be lost.
              if (new URL(normalised).pathname !== '/') {
                throw invalid(`Адрес без пути, только сайт: ${it}`);
              }

              if (normalised.length > MAX_ADDRESS_LENGTH) {
                throw invalid(`Слишком длинный адрес: ${it}`);
              }

              return normalised;
            }),
        ),
      ];

      if (!descriptor.multipleAddresses && addresses.length > 1) {
        throw invalid('Этому источнику нужен один адрес');
      }

      row.addresses = addresses;

      if (
        row.lastWorkingAddress &&
        !addresses.includes(row.lastWorkingAddress)
      ) {
        row.lastWorkingAddress = null;
      }
    }

    if (typeof patch.proxy_url === 'string') {
      // The admin page shows the password masked; the stored one stands in.
      const proxyUrl = unmaskProxy(patch.proxy_url.trim(), row.proxyUrl);

      if (proxyUrl.length > MAX_SETTING_LENGTH) {
        throw invalid('Слишком длинный адрес прокси');
      }

      try {
        parseProxyUrl(proxyUrl, 'Прокси');
      } catch (error) {
        throw invalid(errorText(error));
      }

      row.proxyUrl = proxyUrl;
    }

    if (
      typeof patch.credential === 'string' &&
      patch.credential.trim().length > MAX_SETTING_LENGTH
    ) {
      throw invalid('Слишком длинные учётные данные');
    }

    if (typeof patch.credential === 'string' && descriptor.usesCredential) {
      row.credential = patch.credential.trim() || null;
    }

    if (patch.settings && typeof patch.settings === 'object') {
      const next = { ...defaultFetcherSettings(type), ...(row.settings ?? {}) };

      for (const field of descriptor.settingsFields) {
        const value = patch.settings[field.key];

        if (field.type === 'boolean' && typeof value === 'boolean') {
          next[field.key] = value;
        }

        if (field.type === 'string' && typeof value === 'string') {
          next[field.key] = value.trim().slice(0, 512);
        }
      }

      row.settings = next;
    }

    await this.fetchers.save(row);

    return toWireFetcher(row);
  }

  /** Tries every address, so an admin sees which mirrors answer. */
  async test(type: BookFetcherType): Promise<IBookFetcherTestResult> {
    const row = await this.get(type);
    const plugin = FETCHER_PLUGINS[type];
    let host: ReturnType<typeof createHost>;

    try {
      host = createHost({
        proxyUrl: row.proxyUrl,
        timeoutMs: SEARCH_REQUEST_TIMEOUT_MS,
      });
    } catch (error) {
      return {
        results: row.addresses.map((address) => ({
          address,
          success: false,
          error: `proxy is unusable: ${errorText(error)}`,
        })),
      };
    }

    const results = await Promise.all(
      row.addresses.map(async (address) => {
        try {
          return {
            address,
            ...(await plugin.test(configFor(row, address), host)),
          };
        } catch (error) {
          return { address, success: false, error: errorText(error) };
        }
      }),
    );

    const working = results.find((it) => it.success);

    if (working && !row.lastWorkingAddress) {
      await this.fetchers.update(row.id, {
        lastWorkingAddress: working.address,
      });
    }

    return { results };
  }

  /** Every enabled catalog at once; one failing does not fail the rest. */
  search(
    query: string,
    uid: number,
    secret: string,
    language?: ShelfLanguage,
  ): Promise<IBookSearchResult> {
    return this.searches.run(() =>
      this.searchAll(query, uid, secret, language),
    );
  }

  /**
   * The file a signed release names, fetched through its catalog's proxy:
   * from the mirror it was found on, else from another, which rebuilds the
   * link from the release's id.
   */
  download(claim: ReleaseClaim): Promise<DownloadedBook> {
    return this.downloads.run(() => this.fetch(claim));
  }

  private async searchAll(
    query: string,
    uid: number,
    secret: string,
    language?: ShelfLanguage,
  ): Promise<IBookSearchResult> {
    const rows = await this.fetchers.find({ where: { enabled: true } });
    const outcome: IBookSearchResult = { releases: [], errors: [] };

    const found = await Promise.all(
      rows
        .filter((row) => row.type in FETCHER_PLUGINS)
        .map(async (row) => {
          const label = BOOK_FETCHER_DESCRIPTORS[row.type].label;

          try {
            const { address, result } = await withDeadline(
              CATALOG_DEADLINE_MS,
              (signal) => {
                const host = createHost({
                  proxyUrl: row.proxyUrl,
                  timeoutMs: SEARCH_REQUEST_TIMEOUT_MS,
                  signal,
                });

                return acrossAddresses(row, (config) =>
                  FETCHER_PLUGINS[row.type].search(
                    { title: query, limit: SEARCH_LIMIT },
                    config,
                    host,
                    signal,
                  ),
                );
              },
            );

            await this.remember(row, address);

            // Catalogs search in every language; narrowing is up to us.
            return result
              .filter(
                (release) => !language || languageOf(release) === language,
              )
              .map(
                (release): IBookRelease => ({
                  fetcher: row.type,
                  fetcher_label: label,
                  title: release.bookTitle ?? release.title,
                  author: release.author ?? null,
                  format: release.format,
                  size: release.sizeBytes,
                  language: release.language ?? null,
                  download_url: row.proxyUrl.trim()
                    ? null
                    : directLink(release.downloadUrl),
                  token: signRelease(
                    {
                      fetcher: row.type,
                      uid,
                      release: { ...release, address } satisfies StoredRelease,
                    },
                    secret,
                  ),
                }),
              );
          } catch (error) {
            this.logger.warn(`${row.type} search failed: ${errorText(error)}`);
            outcome.errors.push({
              fetcher: row.type,
              fetcher_label: label,
              error: errorText(error),
            });

            return [];
          }
        }),
    );

    outcome.releases = found.flat();

    return outcome;
  }

  private async fetch({ fetcher, release: stored }: ReleaseClaim) {
    const row = await this.get(fetcher);
    const plugin = FETCHER_PLUGINS[fetcher];

    if (!row.enabled) {
      throw invalid('Источник отключён, поищите ещё раз');
    }

    // Reached without a proxy, it is reachable by members too: they download
    // from it themselves.
    if (!row.proxyUrl.trim()) {
      throw invalid('Этот источник отдаёт книги напрямую, поищите ещё раз');
    }

    if (!isShelfFormat(stored.format)) {
      throw invalid(`Формат ${stored.format} не поддерживается`);
    }

    const release: Release = { ...stored, format: stored.format };

    let outcome: Awaited<ReturnType<typeof this.fetchFrom>> & {
      address: string;
    };

    try {
      outcome = await withDeadline(DOWNLOAD_DEADLINE_MS, (signal) => {
        const host = createHost({
          proxyUrl: row.proxyUrl,
          timeoutMs: DOWNLOAD_TIMEOUT_MS,
          signal,
        });

        return acrossAddresses(
          row,
          (config, mirror) =>
            this.fetchFrom(
              plugin,
              mirror === stored.address
                ? release
                : { ...release, downloadUrl: null },
              config,
              host,
            ),
          stored.address,
        );
      }).then(({ address, result }) => ({ ...result, address }));
    } catch (error) {
      throw new VaultException(
        ERROR_CODES.EmptyRequest,
        HttpStatus.BAD_GATEWAY,
        `Источник недоступен: ${errorText(error)}`,
      );
    }

    if (outcome.tooBig) {
      throw new VaultException(
        ERROR_CODES.FilesIsTooBig,
        HttpStatus.PAYLOAD_TOO_LARGE,
        `Файл больше ${SHELF_DOWNLOAD_MAX_BYTES / 1024 / 1024} МБ`,
      );
    }

    await this.remember(row, outcome.address);

    return {
      fileName: outcome.fileName,
      contentType: outcome.contentType || 'application/octet-stream',
      contents: outcome.contents,
    };
  }

  /** One mirror's copy; a file over the cap is reported rather than thrown, being as big everywhere. */
  private async fetchFrom(
    plugin: (typeof FETCHER_PLUGINS)[BookFetcherType],
    release: Release,
    config: Parameters<typeof plugin.resolveFile>[1],
    host: ReturnType<typeof createHost>,
  ) {
    const resolved = await plugin.resolveFile(release, config, host);

    try {
      const file = await downloadCapped(
        host,
        resolved.url,
        resolved.headers,
        SHELF_DOWNLOAD_MAX_BYTES,
      );

      return {
        tooBig: false,
        fileName: resolved.fileName,
        contentType: file.contentType,
        contents: file.contents,
      };
    } catch (error) {
      if (error instanceof DownloadTooBigError) {
        return {
          tooBig: true,
          fileName: resolved.fileName,
          contentType: '',
          contents: Buffer.alloc(0),
        };
      }

      throw error;
    }
  }

  private async get(type: BookFetcherType): Promise<BookFetcher> {
    await this.ensureRows();

    const row = await this.fetchers.findOne({ where: { type } });

    if (!row) {
      throw new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);
    }

    return row;
  }

  /**
   * The mirror that answered is tried first next time, for everyone. Only a
   * hint: failing to note it never costs the answer itself.
   */
  private async remember(row: BookFetcher, address: string): Promise<void> {
    if (row.lastWorkingAddress === address) {
      return;
    }

    row.lastWorkingAddress = address;

    try {
      await this.fetchers.update(row.id, { lastWorkingAddress: address });
    } catch (error) {
      this.logger.warn(
        `${row.type}: last working mirror not saved: ${errorText(error)}`,
      );
    }
  }
}

const toWireFetcher = (row: BookFetcher): IBookFetcher => {
  const descriptor = BOOK_FETCHER_DESCRIPTORS[row.type];

  return {
    type: row.type,
    label: descriptor.label,
    enabled: !!row.enabled,
    addresses: row.addresses ?? [],
    multiple_addresses: descriptor.multipleAddresses,
    address_hint: descriptor.addressHint,
    last_working_address: row.lastWorkingAddress,
    proxy_url: maskProxy(row.proxyUrl),
    uses_credential: descriptor.usesCredential,
    has_credential: !!row.credential,
    settings: { ...defaultFetcherSettings(row.type), ...(row.settings ?? {}) },
    fields: descriptor.settingsFields,
  };
};
