import type { DocumentFormat } from '@vault/common/constants';

export interface ParsedDocument {
  format: DocumentFormat;
  /** Empty when the document does not name itself. */
  title: string;
  /** Authors joined for display; empty when none are named. */
  author: string;
  /** Annotation as plain text, paragraphs split by blank lines; empty when none. */
  description?: string;
  /** Four digits, or empty. */
  year?: string;
  /** Primary language subtag such as `ru`, or empty. */
  language?: string;
  genres?: string[];
  /** Raw bytes of the embedded cover image, as found in the document. */
  cover?: Buffer;
}
