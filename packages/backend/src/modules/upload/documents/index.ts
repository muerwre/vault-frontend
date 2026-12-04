import { DOCUMENT_FORMATS, type DocumentFormat } from '@vault/common/constants';

import { parseEpub } from './epub';
import { parseFb2, parseFb2Zip } from './fb2';
import { parseTxt } from './txt';
import type { ParsedDocument } from './types';

export { InvalidDocumentError } from './errors';
export { parseDocumentIsolated } from './isolated';
export type { ParsedDocument } from './types';

const PARSERS: Record<DocumentFormat, (contents: Buffer) => ParsedDocument> = {
  [DOCUMENT_FORMATS.TXT]: parseTxt,
  [DOCUMENT_FORMATS.FB2]: (contents) => parseFb2(contents),
  [DOCUMENT_FORMATS.FB2_ZIP]: parseFb2Zip,
  [DOCUMENT_FORMATS.EPUB]: parseEpub,
};

/**
 * Verifies that the contents really are a document of the given format and reads
 * its title, authors and cover. Throws {@link InvalidDocumentError} otherwise.
 */
export const parseDocument = (
  contents: Buffer,
  format: DocumentFormat,
): ParsedDocument => PARSERS[format](contents);
