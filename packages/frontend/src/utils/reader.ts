import { DOCUMENT_FORMATS, DocumentFormat } from '@vault/common/constants';

import { IFile } from '~/types';

/**
 * Engines that render a book in the reader. Each one is loaded on demand when
 * a book of one of its formats is opened.
 */
export enum ReaderEngine {
  Foliate = 'foliate',
}

/**
 * The engine each readable format opens with. A format left out is offered as a
 * download only.
 */
const ENGINE_BY_FORMAT: Partial<Record<DocumentFormat, ReaderEngine>> = {
  [DOCUMENT_FORMATS.EPUB]: ReaderEngine.Foliate,
  [DOCUMENT_FORMATS.FB2]: ReaderEngine.Foliate,
  [DOCUMENT_FORMATS.FB2_ZIP]: ReaderEngine.Foliate,
};

/** The engine a document opens with, or null if it can't be read in place. */
export const readerEngineOf = (file?: IFile): ReaderEngine | null => {
  const format = file?.metadata?.document_format;

  return (format && ENGINE_BY_FORMAT[format]) || null;
};

const positionKey = (id: IFile['id']) => `vault__reader_position:${id}`;

/**
 * Where a reader last left a book. The value is opaque to everything but the
 * engine that wrote it.
 */
export const readerPosition = {
  get(id: IFile['id']): string | undefined {
    try {
      return localStorage.getItem(positionKey(id)) ?? undefined;
    } catch {
      return undefined;
    }
  },

  set(id: IFile['id'], position: string) {
    try {
      localStorage.setItem(positionKey(id), position);
    } catch {
      // Storage can be full or unavailable; the book just opens from the start.
    }
  },
};
