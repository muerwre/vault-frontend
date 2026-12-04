import { DOCUMENT_FORMATS } from '@vault/common/constants';

import { InvalidDocumentError } from './errors';
import type { ParsedDocument } from './types';

const UTF16_BOMS = [Buffer.from([0xff, 0xfe]), Buffer.from([0xfe, 0xff])];

/**
 * Plain text in any byte encoding. UTF-16 is recognised only by its byte-order
 * mark; otherwise a NUL byte means the file is binary, whatever it is named.
 */
export const parseTxt = (contents: Buffer): ParsedDocument => {
  const utf16 = UTF16_BOMS.some((bom) => contents.subarray(0, 2).equals(bom));

  if (!utf16 && contents.includes(0)) {
    throw new InvalidDocumentError('binary data in a text file');
  }

  if (contents.subarray(utf16 ? 2 : 0).every((byte) => byte <= 0x20)) {
    throw new InvalidDocumentError('empty text file');
  }

  return { format: DOCUMENT_FORMATS.TXT, title: '', author: '' };
};
