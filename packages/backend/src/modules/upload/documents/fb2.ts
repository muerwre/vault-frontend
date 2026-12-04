import { DOCUMENT_FORMATS } from '@vault/common/constants';

import {
  fb2GenreName,
  languageOf,
  fb2AnnotationOf,
  uniqueGenres,
  yearOf,
} from './details';
import { InvalidDocumentError } from './errors';
import type { ParsedDocument } from './types';
import {
  asArray,
  decodeXml,
  isNode,
  parseXml,
  textOf,
  type XmlNode,
} from './xml';
import { listZip, readZipEntry } from './zip';

const ARRAY_TAGS = new Set(['author', 'binary', 'image', 'genre']);

/**
 * Ceiling on a FictionBook document, packed or not. Illustrated books stay well
 * under it; parsing far more is a denial of service, not a book.
 */
export const MAX_FB2_BYTES = 48 * 1024 * 1024;

const authorName = (author: unknown): string => {
  if (!isNode(author)) {
    return '';
  }

  const full = ['first-name', 'middle-name', 'last-name']
    .map((part) => textOf(author[part]))
    .filter(Boolean)
    .join(' ');

  return full || textOf(author.nickname);
};

/** The `<binary>` the title page's cover image points at. */
const findCover = (root: XmlNode, titleInfo: XmlNode): Buffer | undefined => {
  const coverpage = isNode(titleInfo.coverpage) ? titleInfo.coverpage : null;
  const href = asArray(coverpage?.image)
    .filter(isNode)
    .map((image) => String(image['@_href'] ?? ''))
    .find(Boolean);

  if (!href?.startsWith('#')) {
    return undefined;
  }

  const binary = asArray(root.binary)
    .filter(isNode)
    .find((node) => node['@_id'] === href.slice(1));
  const payload = binary ? textOf(binary).replace(/\s+/g, '') : '';

  return payload ? Buffer.from(payload, 'base64') : undefined;
};

/**
 * A FictionBook document. It must have the `FictionBook` root and a
 * `description/title-info` block; everything inside that is optional.
 */
export const parseFb2 = (
  contents: Buffer,
  format: ParsedDocument['format'] = DOCUMENT_FORMATS.FB2,
): ParsedDocument => {
  if (contents.length > MAX_FB2_BYTES) {
    throw new InvalidDocumentError('document is too big to parse');
  }

  const xml = decodeXml(contents);
  const parsed = parseXml(xml, (name) => ARRAY_TAGS.has(name));
  const root = parsed.FictionBook;
  const description = isNode(root) ? root.description : null;
  const titleInfo = isNode(description) ? description['title-info'] : null;

  if (!isNode(root) || !isNode(titleInfo)) {
    throw new InvalidDocumentError('not a FictionBook document');
  }

  return {
    format,
    title: textOf(titleInfo['book-title']),
    author: asArray(titleInfo.author)
      .map(authorName)
      .filter(Boolean)
      .join(', '),
    description: fb2AnnotationOf(xml),
    year: yearOf(
      String(isNode(titleInfo.date) ? (titleInfo.date['@_value'] ?? '') : ''),
      textOf(titleInfo.date),
      textOf(
        isNode(description) && isNode(description['publish-info'])
          ? description['publish-info'].year
          : '',
      ),
    ),
    language: languageOf(textOf(titleInfo.lang)),
    genres: uniqueGenres(
      asArray(titleInfo.genre).map(textOf).map(fb2GenreName),
    ),
    cover: findCover(root, titleInfo),
  };
};

/** A zip holding exactly one FictionBook document. */
export const parseFb2Zip = (contents: Buffer): ParsedDocument => {
  const documents = listZip(contents).filter(
    ({ name }) =>
      !name.startsWith('__MACOSX/') && name.toLowerCase().endsWith('.fb2'),
  );

  if (documents.length !== 1) {
    throw new InvalidDocumentError(
      `expected one .fb2 in the archive, found ${documents.length}`,
    );
  }

  return parseFb2(
    readZipEntry(contents, documents[0].name, MAX_FB2_BYTES),
    DOCUMENT_FORMATS.FB2_ZIP,
  );
};
