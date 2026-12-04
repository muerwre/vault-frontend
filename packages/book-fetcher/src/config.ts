import { SHELF_DOWNLOAD_MAX_BYTES } from '@vault/common/constants';

export interface BookFetcherConfig {
  /** Where the backend calls this service. */
  port: number;
  /** Shared with the backend's `BOOK_FETCHER_KEY`, both ways. */
  key: string;
  /** The backend's API root, for reporting downloads. */
  backendUrl: string;
  /** The catalogs' settings, kept across restarts. */
  settingsPath: string;
  /** Downloads at a time. */
  concurrency: number;
  /** Per request to a catalog while searching; some answer in half a minute. */
  searchTimeoutMs: number;
  /** Per request while downloading; files arrive slowly. */
  downloadTimeoutMs: number;
  maxDownloadBytes: number;
}

const positiveInt = (raw: string | undefined, fallback: number): number => {
  const value = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/** Reads the environment; throws on what the service cannot run without. */
export const loadConfig = (
  env: NodeJS.ProcessEnv = process.env,
): BookFetcherConfig => {
  const backendUrl = (env.BOOK_FETCHER_BACKEND_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  const key = (env.BOOK_FETCHER_KEY ?? '').trim();

  if (!/^https?:\/\//.test(backendUrl)) {
    throw new Error('BOOK_FETCHER_BACKEND_URL must be an http(s) url');
  }

  if (!key) {
    throw new Error('BOOK_FETCHER_KEY is not set');
  }

  return {
    port: positiveInt(env.BOOK_FETCHER_PORT, 7780),
    key,
    backendUrl,
    settingsPath:
      (env.BOOK_FETCHER_SETTINGS ?? '').trim() || './data/fetchers.json',
    concurrency: positiveInt(env.BOOK_FETCHER_CONCURRENCY, 2),
    searchTimeoutMs:
      positiveInt(env.BOOK_FETCHER_SEARCH_TIMEOUT_SEC, 45) * 1000,
    downloadTimeoutMs:
      positiveInt(env.BOOK_FETCHER_DOWNLOAD_TIMEOUT_SEC, 120) * 1000,
    maxDownloadBytes: SHELF_DOWNLOAD_MAX_BYTES,
  };
};
