import type { DocumentFormat } from '@vault/common/constants';

export interface ParsedDocument {
  format: DocumentFormat;
  /** Empty when the document does not name itself. */
  title: string;
  /** Authors joined for display; empty when none are named. */
  author: string;
  /** Raw bytes of the embedded cover image, as found in the document. */
  cover?: Buffer;
}
