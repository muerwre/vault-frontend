import type { BookFetcherType } from '../constants/shelf';

/**
 * The book fetcher's wire contract. It keeps its catalogs' settings itself;
 * the backend calls it to search, start downloads and administer catalogs,
 * and it reports back on a download's request.
 */

/** One file a catalog offers. Its download url is absolute. */
export interface BookRelease {
  guid: string;
  title: string;
  bookTitle?: string;
  author?: string | null;
  downloadUrl: string | null;
  sizeBytes: number | null;
  format: string;
  language?: string | null;
}

/** A release with the mirror it was found on, as a download names it. */
export interface StoredRelease extends BookRelease {
  address: string;
}

export interface BookFetcherSearchRequest {
  query: string;
  limit: number;
}

/** One enabled catalog's answer; a catalog that failed has `error` and no releases. */
export interface BookFetcherCatalogResult {
  fetcher: BookFetcherType;
  label: string;
  releases: StoredRelease[];
  error?: string;
}

export interface BookFetcherSearchResponse {
  results: BookFetcherCatalogResult[];
}

export interface BookFetcherDownloadRequest {
  request_id: number;
  fetcher: BookFetcherType;
  release: StoredRelease;
}

export interface BookFetcherHealth {
  ok: true;
  /** Whether any enabled catalog answered its last check. */
  available: boolean;
  /** Downloads queued or under way. */
  downloads: number;
}

/** A download's progress, as the fetcher reports it, about the release it names. */
export type BookFetcherStatus =
  | { status: 'downloading'; release: string }
  | {
      status: 'failed';
      release: string;
      /** Shown to the requester as is. */
      error: string;
      /** A network failure worth another attempt later. */
      retryable: boolean;
    };
