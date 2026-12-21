import { ComponentType, lazy, LazyExoticComponent } from 'react';

import { ReaderEngine } from '~/utils/reader';

import { ReaderEngineProps } from './types';

/**
 * Engine components, each in its own chunk, so opening a book loads only the
 * engine its format needs.
 */
export const READER_ENGINES: Record<
  ReaderEngine,
  LazyExoticComponent<ComponentType<ReaderEngineProps>>
> = {
  [ReaderEngine.Foliate]: lazy(() =>
    import('./FoliateReader').then((it) => ({ default: it.FoliateReader })),
  ),
};
