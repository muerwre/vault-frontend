/** Catalogs the shelf can search and download books from. */
export const BOOK_FETCHER_TYPES = {
  FLIBUSTA: 'flibusta',
  LIBGEN: 'libgen',
  INPX_WEB: 'inpx-web',
} as const;

export type BookFetcherType =
  (typeof BOOK_FETCHER_TYPES)[keyof typeof BOOK_FETCHER_TYPES];

/** A download request's lifecycle. `done` requests have become shelf books. */
export const BOOK_REQUEST_STATUSES = {
  PENDING: 'pending',
  DOWNLOADING: 'downloading',
  FAILED: 'failed',
  DONE: 'done',
} as const;

export type BookRequestStatus =
  (typeof BOOK_REQUEST_STATUSES)[keyof typeof BOOK_REQUEST_STATUSES];

/** Which books a shelf list holds: the viewer's own, or everyone's published ones. */
export const SHELF_SCOPES = {
  MINE: 'mine',
  SHARED: 'shared',
} as const;

export type ShelfScope = (typeof SHELF_SCOPES)[keyof typeof SHELF_SCOPES];

/** Largest file a download request may fetch. */
export const SHELF_DOWNLOAD_MAX_BYTES = 20 * 1024 * 1024;

/** Most unfinished download requests a user may hold at once. */
export const SHELF_MAX_OPEN_REQUESTS = 10;

/** Shortest search string the catalogs are asked about. */
export const SHELF_SEARCH_MIN_LENGTH = 2;

/** Pauses before each automatic retry of a download that failed on the network. */
export const BOOK_REQUEST_RETRY_DELAYS_MS = [
  60 * 1000,
  5 * 60 * 1000,
  15 * 60 * 1000,
] as const;
