import { documentFormatOf } from '@vault/common/constants';
import type { IShelfBook } from '@vault/common/types';

/** The format the book was stored in: from its metadata, else its file name. */
export const bookFormat = (book: IShelfBook): string | null => {
  const format = book.file.metadata?.document_format;

  return typeof format === 'string' ? format : documentFormatOf(book.file.url);
};

export const bookTitle = (book: IShelfBook): string =>
  book.title || 'Без названия';
