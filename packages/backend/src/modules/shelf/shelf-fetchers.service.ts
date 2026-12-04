import {
  HttpStatus,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ERROR_CODES, type BookFetcherType } from '@vault/common/constants';
import type {
  IBookFetcher,
  IBookFetcherPatch,
  IBookFetcherTestResult,
  IBookRelease,
  IBookSearchResult,
} from '@vault/common/types';
import { Repository } from 'typeorm';

import { BookFetcher, type StoredRelease } from '../../entities/shelf.entity';
import { VaultException } from '../../globals/exceptions';
import { parseProxyUrl } from '../../globals/proxy';

import { createHost } from './fetcher-host';
import {
  FETCHER_PLUGINS,
  type BookFetcherPlugin,
  type FetcherConfig,
  type FetcherHost,
} from './fetchers';
import { signRelease } from './release-token';

/** Per request to a catalog. */
export const SEARCH_REQUEST_TIMEOUT_MS = 20_000;

/** Results asked of each catalog. */
const SEARCH_LIMIT = 30;

/** Catalogs that work without setup start enabled. */
const ENABLED_BY_DEFAULT: Partial<Record<BookFetcherType, boolean>> = {
  'inpx-web': true,
};

export class AllAddressesFailedError extends Error {
  constructor(public readonly failures: { address: string; error: string }[]) {
    super(
      failures.length === 0
        ? 'no address configured'
        : failures.map((it) => `${it.address}: ${it.error}`).join('; '),
    );
    this.name = 'AllAddressesFailedError';
  }
}

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Trailing slashes off, so the same mirror is never listed twice. */
const normaliseAddress = (raw: string): string | null => {
  try {
    const url = new URL(raw.trim());

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }

    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
};

@Injectable()
export class ShelfFetchersService implements OnApplicationBootstrap {
  private readonly logger = new Logger('ShelfFetchers');

  constructor(
    @InjectRepository(BookFetcher)
    private readonly fetchers: Repository<BookFetcher>,
  ) {}

  /** Every known catalog has a row, prefilled from its defaults. */
  async onApplicationBootstrap(): Promise<void> {
    await this.ensureRows();
  }

  async ensureRows(): Promise<void> {
    const existing = new Set(
      (await this.fetchers.find({ select: { type: true } })).map(
        (it) => it.type,
      ),
    );

    for (const plugin of Object.values(FETCHER_PLUGINS)) {
      if (existing.has(plugin.type)) {
        continue;
      }

      await this.fetchers
        .insert({
          type: plugin.type,
          enabled: ENABLED_BY_DEFAULT[plugin.type] ?? false,
          addresses: plugin.defaultAddresses,
          lastWorkingAddress: null,
          proxyUrl: '',
          credential: null,
          settings: defaultSettings(plugin),
        })
        // Another instance booting at the same time already made it.
        .catch((): void => undefined);
    }
  }

  async list(): Promise<IBookFetcher[]> {
    await this.ensureRows();

    const rows = await this.fetchers.find();

    return Object.values(FETCHER_PLUGINS).flatMap((plugin) => {
      const row = rows.find((it) => it.type === plugin.type);
      return row ? [toWireFetcher(row, plugin)] : [];
    });
  }

  async get(type: BookFetcherType): Promise<BookFetcher> {
    await this.ensureRows();

    const row = await this.fetchers.findOne({ where: { type } });

    if (!row) {
      throw new VaultException(ERROR_CODES.EmptyRequest, HttpStatus.NOT_FOUND);
    }

    return row;
  }

  async patch(
    type: BookFetcherType,
    patch: IBookFetcherPatch,
  ): Promise<IBookFetcher> {
    const plugin = FETCHER_PLUGINS[type];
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

              return normalised;
            }),
        ),
      ];

      if (!plugin.multipleAddresses && addresses.length > 1) {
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
      try {
        parseProxyUrl(patch.proxy_url, 'Прокси');
      } catch (error) {
        throw invalid(errorText(error));
      }

      row.proxyUrl = patch.proxy_url.trim();
    }

    if (typeof patch.credential === 'string' && plugin.usesCredential) {
      row.credential = patch.credential.trim() || null;
    }

    if (patch.settings && typeof patch.settings === 'object') {
      row.settings = mergeSettings(plugin, row.settings, patch.settings);
    }

    await this.fetchers.save(row);

    return toWireFetcher(row, plugin);
  }

  /** Tries every configured address, so an admin sees which mirrors answer. */
  async test(type: BookFetcherType): Promise<IBookFetcherTestResult> {
    const plugin = FETCHER_PLUGINS[type];
    const row = await this.get(type);
    const host = this.hostFor(row, SEARCH_REQUEST_TIMEOUT_MS);

    const results = await Promise.all(
      row.addresses.map(async (address) => {
        try {
          const result = await plugin.test(configFor(row, address), host);
          return { address, ...result };
        } catch (error) {
          return { address, success: false, error: errorText(error) };
        }
      }),
    );

    return { results };
  }

  /** Every enabled catalog, searched at once; one failing does not fail the rest. */
  async search(
    rawQuery: string,
    uid: number,
    secret: string,
  ): Promise<IBookSearchResult> {
    const rows = (
      await this.fetchers.find({ where: { enabled: true } })
    ).filter((row) => row.type in FETCHER_PLUGINS);
    const outcome: IBookSearchResult = { releases: [], errors: [] };

    const found = await Promise.all(
      rows.map(async (row) => {
        const plugin = FETCHER_PLUGINS[row.type];

        try {
          const { address, result } = await this.acrossAddresses(
            row,
            SEARCH_REQUEST_TIMEOUT_MS,
            (config, host) =>
              plugin.search(
                { title: rawQuery, limit: SEARCH_LIMIT },
                config,
                host,
              ),
          );

          return result.map(
            (release): IBookRelease => ({
              fetcher: row.type,
              fetcher_label: plugin.label,
              title: release.bookTitle ?? release.title,
              author: release.author ?? null,
              format: release.format,
              size: release.sizeBytes,
              language: release.language ?? null,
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
            fetcher_label: plugin.label,
            error: errorText(error),
          });

          return [];
        }
      }),
    );

    outcome.releases = found.flat();

    return outcome;
  }

  /**
   * Runs `work` against the last address that answered, then the others in
   * order; the first that answers is remembered for everyone.
   */
  async acrossAddresses<T>(
    row: BookFetcher,
    timeoutMs: number,
    work: (
      config: FetcherConfig,
      host: FetcherHost,
      address: string,
    ) => Promise<T>,
    preferred: string | null = row.lastWorkingAddress,
  ): Promise<{ address: string; result: T }> {
    const host = this.hostFor(row, timeoutMs);
    const ordered = [
      ...(preferred && row.addresses.includes(preferred) ? [preferred] : []),
      ...row.addresses.filter((it) => it !== preferred),
    ];
    const failures: { address: string; error: string }[] = [];

    for (const address of ordered) {
      try {
        const result = await work(configFor(row, address), host, address);

        if (address !== row.lastWorkingAddress) {
          row.lastWorkingAddress = address;
          await this.fetchers.update(row.id, { lastWorkingAddress: address });
        }

        return { address, result };
      } catch (error) {
        failures.push({ address, error: errorText(error) });
      }
    }

    throw new AllAddressesFailedError(failures);
  }

  hostFor(
    row: BookFetcher,
    timeoutMs: number,
    signal?: AbortSignal,
  ): FetcherHost {
    try {
      return createHost({ proxyUrl: row.proxyUrl, timeoutMs, signal });
    } catch (error) {
      throw new Error(`proxy is unusable: ${errorText(error)}`);
    }
  }
}

const invalid = (message: string): VaultException =>
  new VaultException(
    ERROR_CODES.IncorrectData,
    HttpStatus.BAD_REQUEST,
    message,
  );

export const configFor = (
  row: BookFetcher,
  address: string,
): FetcherConfig => ({
  baseUrl: address,
  credential: row.credential,
  settings: {
    ...defaultSettings(FETCHER_PLUGINS[row.type]),
    ...(row.settings ?? {}),
  },
});

const defaultSettings = (
  plugin: BookFetcherPlugin,
): Record<string, string | boolean> =>
  Object.fromEntries(
    plugin.settingsFields.map((field) => [field.key, field.default]),
  );

/** Only the plugin's own fields, each of its declared type. */
const mergeSettings = (
  plugin: BookFetcherPlugin,
  current: Record<string, string | boolean>,
  incoming: Record<string, unknown>,
): Record<string, string | boolean> => {
  const next = { ...defaultSettings(plugin), ...(current ?? {}) };

  for (const field of plugin.settingsFields) {
    const value = incoming[field.key];

    if (field.type === 'boolean' && typeof value === 'boolean') {
      next[field.key] = value;
    }

    if (field.type === 'string' && typeof value === 'string') {
      next[field.key] = value.trim().slice(0, 512);
    }
  }

  return next;
};

const toWireFetcher = (
  row: BookFetcher,
  plugin: BookFetcherPlugin,
): IBookFetcher => ({
  type: plugin.type,
  label: plugin.label,
  enabled: !!row.enabled,
  addresses: row.addresses ?? [],
  multiple_addresses: plugin.multipleAddresses,
  address_hint: plugin.addressHint,
  last_working_address: row.lastWorkingAddress,
  proxy_url: row.proxyUrl,
  uses_credential: plugin.usesCredential,
  has_credential: !!row.credential,
  settings: { ...defaultSettings(plugin), ...(row.settings ?? {}) },
  fields: plugin.settingsFields,
});
