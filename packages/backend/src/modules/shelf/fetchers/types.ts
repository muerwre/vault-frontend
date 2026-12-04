import type { BookFetcherType } from '@vault/common/constants';
import type { IBookFetcherField } from '@vault/common/types';

/**
 * Book catalogs, in the shape of BookOrbit indexer plugins: a catalog only
 * searches, tests and resolves a file, and reaches the network through `host`,
 * which applies its proxy and timeout.
 */

/** Formats the shelf stores, best first. A catalog offers nothing else. */
export const SHELF_FORMATS = ['fb2', 'epub', 'txt'] as const;

export type ShelfFormat = (typeof SHELF_FORMATS)[number];

export const isShelfFormat = (value: unknown): value is ShelfFormat =>
  typeof value === 'string' &&
  (SHELF_FORMATS as readonly string[]).includes(value);

export interface FetcherConfig {
  /** One mirror; several are tried by the caller, one at a time. */
  baseUrl: string;
  credential: string | null;
  settings: Record<string, string | boolean>;
}

export interface FetcherQuery {
  title: string;
  author?: string;
  limit: number;
}

export type FetcherFailureKind =
  | 'timeout'
  | 'unreachable'
  | 'unauthorized'
  | 'throttled'
  | 'error';

export class FetcherFailure extends Error {
  constructor(
    public readonly kind: FetcherFailureKind,
    message: string,
  ) {
    super(message);
    this.name = 'FetcherFailure';
  }
}

export interface FetcherHost {
  fetch(
    url: string,
    init?: { method?: string; headers?: Record<string, string> },
  ): Promise<Response>;
  fail(kind: FetcherFailureKind, message: string): FetcherFailure;
}

/** One file a catalog offers. Its download url is absolute. */
export interface Release {
  guid: string;
  title: string;
  bookTitle?: string;
  author?: string | null;
  downloadUrl: string | null;
  sizeBytes: number | null;
  format: ShelfFormat;
  language?: string | null;
}

export interface ResolvedFile {
  url: string;
  /** Ends with the extension the bytes arrive in, `.zip` included. */
  fileName: string;
  format: ShelfFormat;
  /** Sent with the download. */
  headers?: Record<string, string>;
}

export interface FetcherTestResult {
  success: boolean;
  error?: string;
  name?: string;
}

export interface BookFetcherPlugin {
  type: BookFetcherType;
  label: string;
  /** Prefilled address for a fresh install; null when there is nothing to guess. */
  defaultAddresses: string[];
  addressHint: string;
  multipleAddresses: boolean;
  usesCredential: boolean;
  settingsFields: IBookFetcherField[];
  search(
    query: FetcherQuery,
    config: FetcherConfig,
    host: FetcherHost,
    signal?: AbortSignal,
  ): Promise<Release[]>;
  test(config: FetcherConfig, host: FetcherHost): Promise<FetcherTestResult>;
  resolveFile(
    release: Release,
    config: FetcherConfig,
    host: FetcherHost,
  ): Promise<ResolvedFile>;
}
