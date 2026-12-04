import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import { dirname } from 'path';

import {
  BOOK_FETCHER_DESCRIPTORS,
  defaultFetcherSettings,
  type BookFetcherType,
} from '@vault/common/constants';
import type { IBookFetcher, IBookFetcherPatch } from '@vault/common/types';
import { normaliseAddress, parseProxyUrl } from '@vault/common/utils';

/** Catalogs that work without setup start enabled. */
const ENABLED_BY_DEFAULT: Partial<Record<BookFetcherType, boolean>> = {
  'inpx-web': true,
};

/** A catalog as the settings file keeps it. */
export interface StoredFetcher {
  type: BookFetcherType;
  enabled: boolean;
  addresses: string[];
  /** Tried first; the others follow when it fails. */
  last_working_address: string | null;
  proxy_url: string;
  credential: string | null;
  settings: Record<string, string | boolean>;
  available: boolean | null;
  checked_at: string | null;
}

/** A change refused for what it says, shown to the admin as is. */
export class InvalidSettingsError extends Error {}

const fresh = (type: BookFetcherType): StoredFetcher => ({
  type,
  enabled: ENABLED_BY_DEFAULT[type] ?? false,
  addresses: [...BOOK_FETCHER_DESCRIPTORS[type].defaultAddresses],
  last_working_address: null,
  proxy_url: '',
  credential: null,
  settings: defaultFetcherSettings(type),
  available: null,
  checked_at: null,
});

/**
 * The catalogs' settings, in one JSON file. A catalog this build knows but the
 * file lacks gets an entry from its defaults; an entry for one it no longer
 * knows is kept, disabled, in case it returns. Written whole, through a
 * temporary file, so a crash never leaves it half-written.
 */
export class FetcherStore {
  private fetchers = new Map<BookFetcherType, StoredFetcher>();
  /** Entries for catalogs this build does not know. */
  private retired: Record<string, unknown>[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly path: string) {}

  async load(): Promise<void> {
    let saved: Partial<StoredFetcher>[] = [];

    try {
      const parsed = JSON.parse(await readFile(this.path, 'utf8'));
      saved = Array.isArray(parsed?.fetchers) ? parsed.fetchers : [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(
          `cannot read ${this.path}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    const known = new Set<string>(Object.keys(BOOK_FETCHER_DESCRIPTORS));

    this.retired = saved
      .filter(
        (it) => it && typeof it === 'object' && !known.has(String(it.type)),
      )
      .map((it) => ({ ...it, enabled: false }));

    this.fetchers = new Map(
      (Object.keys(BOOK_FETCHER_DESCRIPTORS) as BookFetcherType[]).map(
        (type) => {
          const entry = saved.find((it) => it?.type === type);

          return [
            type,
            entry
              ? {
                  ...fresh(type),
                  ...entry,
                  type,
                  settings: {
                    ...defaultFetcherSettings(type),
                    ...(entry.settings ?? {}),
                  },
                }
              : fresh(type),
          ];
        },
      ),
    );

    await this.save();
  }

  list(): StoredFetcher[] {
    return [...this.fetchers.values()];
  }

  enabled(): StoredFetcher[] {
    return this.list().filter((it) => it.enabled);
  }

  get(type: BookFetcherType): StoredFetcher | undefined {
    return this.fetchers.get(type);
  }

  async update(
    type: BookFetcherType,
    patch: IBookFetcherPatch,
  ): Promise<StoredFetcher> {
    const current = this.fetchers.get(type);

    if (!current) {
      throw new InvalidSettingsError(`unknown catalog ${type}`);
    }

    const descriptor = BOOK_FETCHER_DESCRIPTORS[type];
    const next: StoredFetcher = {
      ...current,
      settings: { ...current.settings },
    };

    if (typeof patch.enabled === 'boolean') {
      next.enabled = patch.enabled;
    }

    if (Array.isArray(patch.addresses)) {
      const addresses = [
        ...new Set(
          patch.addresses
            .filter((it): it is string => typeof it === 'string' && !!it.trim())
            .map((it) => {
              const normalised = normaliseAddress(it);

              if (!normalised) {
                throw new InvalidSettingsError(`Неверный адрес: ${it}`);
              }

              return normalised;
            }),
        ),
      ];

      if (!descriptor.multipleAddresses && addresses.length > 1) {
        throw new InvalidSettingsError('Этому источнику нужен один адрес');
      }

      next.addresses = addresses;

      if (
        next.last_working_address &&
        !addresses.includes(next.last_working_address)
      ) {
        next.last_working_address = null;
      }
    }

    if (typeof patch.proxy_url === 'string') {
      try {
        parseProxyUrl(patch.proxy_url, 'Прокси');
      } catch (error) {
        throw new InvalidSettingsError(
          error instanceof Error ? error.message : String(error),
        );
      }

      next.proxy_url = patch.proxy_url.trim();
    }

    if (typeof patch.credential === 'string' && descriptor.usesCredential) {
      next.credential = patch.credential.trim() || null;
    }

    if (patch.settings && typeof patch.settings === 'object') {
      for (const field of descriptor.settingsFields) {
        const value = patch.settings[field.key];

        if (field.type === 'boolean' && typeof value === 'boolean') {
          next.settings[field.key] = value;
        }

        if (field.type === 'string' && typeof value === 'string') {
          next.settings[field.key] = value.trim().slice(0, 512);
        }
      }
    }

    // Settings changed: the last check no longer says anything.
    next.available = null;
    next.checked_at = null;

    this.fetchers.set(type, next);
    await this.save();

    return next;
  }

  async rememberAddress(type: BookFetcherType, address: string): Promise<void> {
    const current = this.fetchers.get(type);

    if (current && current.last_working_address !== address) {
      this.fetchers.set(type, { ...current, last_working_address: address });
      await this.save();
    }
  }

  async markAvailability(
    type: BookFetcherType,
    available: boolean,
    at = new Date(),
  ): Promise<void> {
    const current = this.fetchers.get(type);

    if (current) {
      this.fetchers.set(type, {
        ...current,
        available,
        checked_at: at.toISOString(),
      });
      await this.save();
    }
  }

  /** Writes are queued, so two at once never interleave. */
  private save(): Promise<void> {
    this.writing = this.writing.then(async () => {
      const tmp = `${this.path}.tmp`;

      await mkdir(dirname(this.path), { recursive: true });
      await writeFile(
        tmp,
        JSON.stringify(
          { fetchers: [...this.list(), ...this.retired] },
          null,
          2,
        ),
        'utf8',
      );
      await rename(tmp, this.path);
    });

    return this.writing;
  }
}

/** A catalog as the admin page shows it; the credential itself never leaves. */
export const toWireFetcher = (stored: StoredFetcher): IBookFetcher => {
  const descriptor = BOOK_FETCHER_DESCRIPTORS[stored.type];

  return {
    type: stored.type,
    label: descriptor.label,
    enabled: stored.enabled,
    addresses: stored.addresses,
    multiple_addresses: descriptor.multipleAddresses,
    address_hint: descriptor.addressHint,
    last_working_address: stored.last_working_address,
    proxy_url: stored.proxy_url,
    uses_credential: descriptor.usesCredential,
    has_credential: !!stored.credential,
    settings: stored.settings,
    fields: descriptor.settingsFields,
    available: stored.available,
    checked_at: stored.checked_at,
  };
};
