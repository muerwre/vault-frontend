import { unzipSync } from 'fflate';

import { InvalidDocumentError } from './errors';

const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** Ceiling on any single entry inflated into memory. */
export const MAX_ZIP_ENTRY_BYTES = 128 * 1024 * 1024;

export interface ZipEntry {
  name: string;
  size: number;
}

export const isZip = (contents: Buffer): boolean =>
  contents.length >= 4 && contents.subarray(0, 4).equals(ZIP_MAGIC);

const unzip = (
  contents: Buffer,
  filter: (entry: ZipEntry) => boolean,
): Record<string, Uint8Array> => {
  try {
    return unzipSync(contents, {
      filter: ({ name, originalSize }) => filter({ name, size: originalSize }),
    });
  } catch (error) {
    throw new InvalidDocumentError(
      `unreadable archive: ${error instanceof Error ? error.message : error}`,
    );
  }
};

/** Every file in the archive, without inflating any of them. */
export const listZip = (contents: Buffer): ZipEntry[] => {
  if (!isZip(contents)) {
    throw new InvalidDocumentError('not a zip archive');
  }

  const entries: ZipEntry[] = [];

  unzip(contents, (entry) => {
    if (!entry.name.endsWith('/')) {
      entries.push(entry);
    }

    return false;
  });

  return entries;
};

/**
 * Inflates one entry. The inflater writes into a buffer of the declared size
 * and never grows it, so an entry that lies about its size cannot exhaust
 * memory — it only comes out truncated, and fails to parse.
 */
export const readZipEntry = (
  contents: Buffer,
  name: string,
  maxBytes = MAX_ZIP_ENTRY_BYTES,
): Buffer => {
  let tooBig = false;

  const files = unzip(contents, (entry) => {
    if (entry.name !== name) {
      return false;
    }

    tooBig = entry.size > maxBytes;

    return !tooBig;
  });

  if (tooBig) {
    throw new InvalidDocumentError(`${name} is too big to unpack`);
  }

  const data = files[name];

  if (!data) {
    throw new InvalidDocumentError(`${name} is missing from the archive`);
  }

  return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
};
