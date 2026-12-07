/** Catalogs the shelf searches and downloads books from. */
export const BOOK_FETCHER_TYPES = {
  FLIBUSTA: 'flibusta',
  LIBGEN: 'libgen',
  INPX_WEB: 'inpx-web',
} as const;

export type BookFetcherType =
  (typeof BOOK_FETCHER_TYPES)[keyof typeof BOOK_FETCHER_TYPES];

/** Largest file a download fetches. */
export const SHELF_DOWNLOAD_MAX_BYTES = 20 * 1024 * 1024;

/** Shortest search string the catalogs are asked about. */
export const SHELF_SEARCH_MIN_LENGTH = 2;

/** Languages a book search can be narrowed to, as catalogs code them. */
export const SHELF_LANGUAGES = ['ru', 'en', 'de', 'fr'] as const;

export type ShelfLanguage = (typeof SHELF_LANGUAGES)[number];

export const isShelfLanguage = (value: unknown): value is ShelfLanguage =>
  typeof value === 'string' &&
  (SHELF_LANGUAGES as readonly string[]).includes(value);
