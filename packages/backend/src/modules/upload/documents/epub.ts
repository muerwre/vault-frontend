import { posix } from 'path';

import { DOCUMENT_FORMATS } from '@vault/common/constants';

import { htmlToText, languageOf, uniqueGenres, yearOf } from './details';
import { InvalidDocumentError } from './errors';
import type { ParsedDocument } from './types';
import {
  asArray,
  decodeXml,
  elementOf,
  isNode,
  parseXml,
  textOf,
  type XmlNode,
} from './xml';
import { listZip, readZipEntry, type ZipEntry } from './zip';

const EPUB_MIMETYPE = 'application/epub+zip';
const CONTAINER = 'META-INF/container.xml';

/** Ceiling on the metadata documents, which are tiny in any real file. */
const MAX_META_BYTES = 4 * 1024 * 1024;

/** Ceiling on a cover image inflated for decoding. */
const MAX_COVER_BYTES = 32 * 1024 * 1024;

const ARRAY_TAGS = new Set([
  'rootfile',
  'item',
  'meta',
  'creator',
  'title',
  'subject',
  'date',
  'language',
  'description',
]);

const readXml = (contents: Buffer, name: string): XmlNode =>
  parseXml(decodeXml(readZipEntry(contents, name, MAX_META_BYTES)), (tag) =>
    ARRAY_TAGS.has(tag),
  );

/** Path of the package document, as `META-INF/container.xml` names it. */
const findPackagePath = (contents: Buffer): string => {
  const container = readXml(contents, CONTAINER).container;
  const rootfiles = isNode(container) ? container.rootfiles : null;
  const path = asArray(isNode(rootfiles) ? rootfiles.rootfile : null)
    .filter(isNode)
    .map((rootfile) => String(rootfile['@_full-path'] ?? ''))
    .find(Boolean);

  if (!path) {
    throw new InvalidDocumentError('container names no package document');
  }

  return path;
};

/**
 * The cover's manifest item, by the EPUB 3 `cover-image` property, else the
 * EPUB 2 `<meta name="cover">`, else any image whose id or path says `cover`.
 */
const findCoverItem = (
  metadata: XmlNode,
  items: XmlNode[],
): XmlNode | undefined => {
  const images = items.filter((item) =>
    String(item['@_media-type'] ?? '').startsWith('image/'),
  );

  const byProperty = images.find((item) =>
    String(item['@_properties'] ?? '')
      .split(/\s+/)
      .includes('cover-image'),
  );

  if (byProperty) {
    return byProperty;
  }

  const declared = asArray(metadata.meta)
    .filter(isNode)
    .find((meta) => meta['@_name'] === 'cover');
  const reference = String(declared?.['@_content'] ?? '');

  if (reference) {
    const byMeta = images.find(
      (item) => item['@_id'] === reference || item['@_href'] === reference,
    );

    if (byMeta) {
      return byMeta;
    }
  }

  return images.find((item) =>
    /cover/i.test(`${item['@_id'] ?? ''} ${item['@_href'] ?? ''}`),
  );
};

/** Manifest hrefs are relative to the package document and URL-encoded. */
const resolveHref = (packagePath: string, href: string): string => {
  let decoded = href;

  try {
    decoded = decodeURIComponent(href);
  } catch {
    // Not encoded after all; use it as written.
  }

  return posix.normalize(posix.join(posix.dirname(packagePath), decoded));
};

const readCover = (
  contents: Buffer,
  entries: ZipEntry[],
  path: string,
): Buffer | undefined => {
  if (!entries.some((entry) => entry.name === path)) {
    return undefined;
  }

  try {
    return readZipEntry(contents, path, MAX_COVER_BYTES);
  } catch {
    // A broken or oversized cover is not a broken document.
    return undefined;
  }
};

/**
 * An EPUB: a zip whose `mimetype` entry, when present, says so, with a
 * container that leads to a package document carrying metadata and a
 * manifest.
 */
export const parseEpub = (contents: Buffer): ParsedDocument => {
  const entries = listZip(contents);
  const names = new Set(entries.map((entry) => entry.name));

  if (names.has('mimetype')) {
    const mimetype = readZipEntry(contents, 'mimetype', 256)
      .toString('ascii')
      .trim();

    if (mimetype !== EPUB_MIMETYPE) {
      throw new InvalidDocumentError(`unexpected mimetype ${mimetype}`);
    }
  }

  if (!names.has(CONTAINER)) {
    throw new InvalidDocumentError('no META-INF/container.xml');
  }

  const packagePath = findPackagePath(contents);

  if (!names.has(packagePath)) {
    throw new InvalidDocumentError(
      `package document ${packagePath} is missing`,
    );
  }

  const pkg = readXml(contents, packagePath).package;
  const metadata = isNode(pkg) ? elementOf(pkg.metadata) : null;
  const manifest = isNode(pkg) ? elementOf(pkg.manifest) : null;

  if (!metadata || !manifest) {
    throw new InvalidDocumentError(
      'package document lacks metadata or manifest',
    );
  }

  const items = asArray(manifest.item).filter(isNode);
  const coverItem = findCoverItem(metadata, items);
  const coverHref = String(coverItem?.['@_href'] ?? '');

  return {
    format: DOCUMENT_FORMATS.EPUB,
    title: asArray(metadata.title).map(textOf).find(Boolean) ?? '',
    author: asArray(metadata.creator).map(textOf).filter(Boolean).join(', '),
    description: htmlToText(
      asArray(metadata.description).map(textOf).find(Boolean) ?? '',
    ),
    year: yearOf(...asArray(metadata.date).map(textOf)),
    language: languageOf(
      asArray(metadata.language).map(textOf).find(Boolean) ?? '',
    ),
    genres: uniqueGenres(asArray(metadata.subject).map(textOf)),
    cover: coverHref
      ? readCover(contents, entries, resolveHref(packagePath, coverHref))
      : undefined,
  };
};
