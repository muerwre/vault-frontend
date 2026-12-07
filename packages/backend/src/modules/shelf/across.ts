import {
  defaultFetcherSettings,
  type BookFetcherType,
} from '@vault/common/constants';

import {
  FetcherFailure,
  type FetcherConfig,
  type FetcherFailureKind,
} from './fetchers';

/** What trying a catalog's mirrors needs of its settings. */
export interface FetcherSettings {
  type: BookFetcherType;
  addresses: string[];
  lastWorkingAddress: string | null;
  credential: string | null;
  settings: Record<string, string | boolean>;
}

/** Failures another attempt later may get past. */
const TRANSIENT: readonly FetcherFailureKind[] = [
  'timeout',
  'unreachable',
  'throttled',
];

export interface AddressFailure {
  address: string;
  error: string;
  transient: boolean;
}

export class AllAddressesFailedError extends Error {
  constructor(public readonly failures: AddressFailure[]) {
    super(
      failures.length === 0
        ? 'no address configured'
        : failures.map((it) => `${it.address}: ${it.error}`).join('; '),
    );
    this.name = 'AllAddressesFailedError';
  }

  /** Every mirror failed on the network rather than on what it answered. */
  get transient(): boolean {
    return (
      this.failures.length > 0 && this.failures.every((it) => it.transient)
    );
  }
}

export const isTransient = (error: unknown): boolean =>
  error instanceof FetcherFailure && TRANSIENT.includes(error.kind);

export const configFor = (
  fetcher: FetcherSettings,
  address: string,
): FetcherConfig => ({
  baseUrl: address,
  credential: fetcher.credential,
  settings: { ...defaultFetcherSettings(fetcher.type), ...fetcher.settings },
});

/**
 * Runs `work` against `preferred` (the last mirror that answered, by default),
 * then the others in order; the first that answers wins.
 */
export const acrossAddresses = async <T>(
  fetcher: FetcherSettings,
  work: (config: FetcherConfig, address: string) => Promise<T>,
  preferred: string | null = fetcher.lastWorkingAddress,
): Promise<{ address: string; result: T }> => {
  const ordered = [
    ...(preferred && fetcher.addresses.includes(preferred) ? [preferred] : []),
    ...fetcher.addresses.filter((it) => it !== preferred),
  ];
  const failures: AddressFailure[] = [];

  for (const address of ordered) {
    try {
      return {
        address,
        result: await work(configFor(fetcher, address), address),
      };
    } catch (error) {
      failures.push({
        address,
        error: error instanceof Error ? error.message : String(error),
        transient: isTransient(error),
      });
    }
  }

  throw new AllAddressesFailedError(failures);
};
