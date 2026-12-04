import type {
  BookFetcherType,
  BookRequestStatus,
} from '../constants/shelf';

export interface IShelfBookFile {
  id: number;
  url: string;
  size: number;
  mime: string;
  metadata: Record<string, unknown>;
}

export interface IShelfBookOwner {
  id: number;
  username: string;
  photo: string | null;
}

/** A book on the shelf: a `document` node and the file it holds. */
export interface IShelfBook {
  id: number;
  title: string;
  author: string;
  description: string;
  /** Four digits, or empty. */
  year: string;
  /** Language subtag such as `ru`, or empty. */
  language: string;
  genres: string[];
  /** The uploaded cover, else the one embedded in the book, else null. */
  cover: string | null;
  /** Whether the cover was uploaded rather than read from the book. */
  has_custom_cover: boolean;
  is_public: boolean;
  file: IShelfBookFile;
  user: IShelfBookOwner;
  created_at: string;
}

export interface IShelfBookList {
  books: IShelfBook[];
  count: number;
}

/** What the owner may change on a book. `cover_id: null` drops an uploaded cover. */
export interface IShelfBookPatch {
  title?: string;
  author?: string;
  description?: string;
  year?: string;
  language?: string;
  genres?: string[];
  cover_id?: number | null;
  is_public?: boolean;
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
  /** Opaque and signed; a download request names its release by it. */
  token: string;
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

/** The part of a release a request remembers. */
export interface IBookRequestRelease {
  fetcher: BookFetcherType;
  fetcher_label: string;
  title: string;
  author: string | null;
  format: string;
  size: number | null;
}

export interface IBookRequest {
  id: number;
  query: string;
  status: BookRequestStatus;
  error: string | null;
  release: IBookRequestRelease;
  /** The book it became, once `done`. */
  node_id: number | null;
  created_at: string;
  updated_at: string;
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
  /** The mirror that answered last; tried first by the next search. */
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
  results: { address: string; success: boolean; error?: string; name?: string }[];
}
