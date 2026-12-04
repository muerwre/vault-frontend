import type {
  BookFetcherDescriptor,
  ShelfFormat,
} from '@vault/common/constants';
import type { BookRelease } from '@vault/common/types';

export { isShelfFormat, SHELF_FORMATS } from '@vault/common/constants';
export type { ShelfFormat } from '@vault/common/constants';

/**
 * Book catalogs, in the shape of BookOrbit indexer plugins: a catalog only
 * searches, tests and resolves a file, and reaches the network through `host`,
 * which applies its proxy and timeout.
 */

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

/** One file a catalog offers, in a format the shelf stores. */
export interface Release extends BookRelease {
  format: ShelfFormat;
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

export interface BookFetcherPlugin extends BookFetcherDescriptor {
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
