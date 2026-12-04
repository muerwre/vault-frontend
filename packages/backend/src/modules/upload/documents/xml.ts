import { XMLParser, XMLValidator, type X2jOptions } from 'fast-xml-parser';
import iconv from 'iconv-lite';

import { InvalidDocumentError } from './errors';

const BOMS: [Buffer, string][] = [
  [Buffer.from([0xef, 0xbb, 0xbf]), 'utf-8'],
  [Buffer.from([0xff, 0xfe]), 'utf-16le'],
  [Buffer.from([0xfe, 0xff]), 'utf-16be'],
];

/**
 * Decodes an XML document by its byte-order mark, else by the encoding its
 * declaration names, else as UTF-8. Single-byte Cyrillic encodings are common
 * in older documents, so anything iconv knows is accepted.
 */
export const decodeXml = (contents: Buffer): string => {
  for (const [bom, encoding] of BOMS) {
    if (contents.subarray(0, bom.length).equals(bom)) {
      return iconv.decode(contents.subarray(bom.length), encoding);
    }
  }

  const head = contents.subarray(0, 256).toString('latin1');
  const declared = /^\s*<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(
    head,
  )?.[1];
  const encoding = declared ?? 'utf-8';

  if (!iconv.encodingExists(encoding)) {
    throw new InvalidDocumentError(`unknown encoding ${encoding}`);
  }

  return iconv.decode(contents, encoding);
};

/**
 * Parses a well-formed document. Namespace prefixes are dropped, so `l:href`
 * and `xlink:href` both read as `@_href`. Values stay strings — a title such
 * as `1984` must not turn into a number.
 *
 * Documents with a DTD are refused outright: no supported format needs one, and it is
 * the only way to declare the entities that make expansion attacks possible.
 */
export const parseXml = (
  xml: string,
  isArray: (name: string) => boolean = () => false,
): Record<string, unknown> => {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new InvalidDocumentError(
      'document type declarations are not allowed',
    );
  }

  const valid = XMLValidator.validate(xml);

  if (valid !== true) {
    throw new InvalidDocumentError(`malformed xml: ${valid.err.msg}`);
  }

  const options: X2jOptions = {
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    parseTagValue: false,
    parseAttributeValue: false,
    isArray: (name) => isArray(name),
  };

  return new XMLParser(options).parse(xml) as Record<string, unknown>;
};

/** Text of a parsed node, whether it came out as a string or an element. */
export const textOf = (node: unknown): string => {
  if (typeof node === 'string') {
    return node.trim();
  }

  if (Array.isArray(node)) {
    return textOf(node[0]);
  }

  if (node && typeof node === 'object' && '#text' in node) {
    return textOf((node as Record<string, unknown>)['#text']);
  }

  return '';
};

export const asArray = <T>(value: T | T[] | undefined | null): T[] =>
  value === undefined || value === null
    ? []
    : Array.isArray(value)
      ? value
      : [value];

export type XmlNode = Record<string, unknown>;

export const isNode = (value: unknown): value is XmlNode =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * An element as a node, or null when it is absent. An empty element parses
 * to `''`, and is still present.
 */
export const elementOf = (value: unknown): XmlNode | null =>
  isNode(value) ? value : value === '' ? {} : null;
