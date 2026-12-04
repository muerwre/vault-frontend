import type {
  BookFetcherType,
  BookRequestStatus,
} from '../constants/shelf';

export interface IShelfBookFile {
  id: number;
  /** Always `document`; lets guest responses drop the address like any file. */
  type: 'document';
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

/** Shelf-only changes, by the book's owner. `cover_id: null` drops an uploaded cover. */
export interface IShelfBookPatch {
  cover_id?: number | null;
  is_public?: boolean;
}

/** Where a document sits on the shelf, when it is a shelf book. */
export interface IDocumentShelf {
  /** The shelf book's own id, for publishing, covers and deleting. */
  book_id: number;
  is_public: boolean;
  has_custom_cover: boolean;
  /** Whether the viewer owns the shelf book. */
  is_owner: boolean;
}

/**
 * A document, wherever it is attached: a shelf book or a comment. Addressed by
 * its file id; everything it says about itself lives in the file.
 */
export interface IDocument {
  id: number;
  title: string;
  author: string;
  description: string;
  year: string;
  language: string;
  genres: string[];
  /** A shelf book's uploaded cover, else the one embedded in the document. */
  cover: string | null;
  format: string;
  size: number;
  /** Empty for guests. */
  url: string;
  /** The uploader. */
  user: IShelfBookOwner;
  /** Whether the viewer may edit what the document says about itself. */
  can_edit: boolean;
  shelf: IDocumentShelf | null;
  /** The viewer's shelf copy of this document, by file id, once taken. */
  shelf_copy_id: number | null;
  /** Whether the viewer may take a copy: a live comment holds it, and they have none. */
  can_shelve: boolean;
  created_at: string;
}

/** What the uploader may change in a document; empty values clear a field. */
export interface IDocumentPatch {
  title?: string;
  author?: string;
  description?: string;
  year?: string;
  language?: string;
  genres?: string[];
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
  /** A pending request retried after a network failure waits until then. */
  next_attempt_at: string | null;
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
  /** Whether a mirror answered the last check; null before the first. */
  available: boolean | null;
  checked_at: string | null;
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
