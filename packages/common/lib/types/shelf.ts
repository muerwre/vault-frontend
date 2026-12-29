import type { BookFetcherType } from '../constants/shelf';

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

/** One file a catalog offers for a search. */
export interface IBookRelease {
  fetcher: BookFetcherType;
  fetcher_label: string;
  title: string;
  author: string | null;
  format: string;
  size: number | null;
  language: string | null;
  /** Opaque and signed; a download through the backend names its release by it. */
  token: string;
  /**
   * Where to download it straight from the catalog, for catalogs reached
   * without a proxy; null means the backend fetches it.
   */
  download_url: string | null;
}

export interface IBookSearchError {
  fetcher: BookFetcherType;
  fetcher_label: string;
  error: string;
}

export interface IBookSearchResult {
  releases: IBookRelease[];
  errors: IBookSearchError[];
}

export interface IBookFetcherField {
  key: string;
  type: 'string' | 'boolean';
  label: string;
  hint?: string;
  default: string | boolean;
}

/** A catalog's settings, as the admin page edits them. */
export interface IBookFetcher {
  type: BookFetcherType;
  label: string;
  enabled: boolean;
  addresses: string[];
  /** Whether several mirrors may be listed; they are tried in turn. */
  multiple_addresses: boolean;
  address_hint: string;
  /** The mirror that answered last; tried first next time. */
  last_working_address: string | null;
  proxy_url: string;
  /** Only for catalogs that take one. Never sent back; `has_credential` says whether one is set. */
  uses_credential: boolean;
  has_credential: boolean;
  settings: Record<string, string | boolean>;
  fields: IBookFetcherField[];
}

export interface IBookFetcherPatch {
  enabled?: boolean;
  addresses?: string[];
  proxy_url?: string;
  /** An empty string clears it; absent leaves it as is. */
  credential?: string;
  settings?: Record<string, string | boolean>;
}

export interface IBookFetcherTestResult {
  results: {
    address: string;
    success: boolean;
    error?: string;
    name?: string;
  }[];
}
