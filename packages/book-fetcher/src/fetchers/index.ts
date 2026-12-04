import type { BookFetcherType } from '@vault/common/constants';

import { flibusta } from './flibusta';
import { inpxWeb } from './inpx-web';
import { libgen } from './libgen';
import type { BookFetcherPlugin } from './types';

/** Every catalog the shelf knows, in the order searches list them. */
export const FETCHER_PLUGINS: Record<BookFetcherType, BookFetcherPlugin> = {
  'inpx-web': inpxWeb,
  flibusta,
  libgen,
};

export const isFetcherType = (value: unknown): value is BookFetcherType =>
  typeof value === 'string' && value in FETCHER_PLUGINS;

export * from './types';
