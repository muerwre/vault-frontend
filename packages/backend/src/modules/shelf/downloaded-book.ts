import { documentFormatOf } from '@vault/common/constants';

import { isZip, listZip, readZipEntry } from '../upload/documents/zip';

/** A downloaded file refused for what it is; the message is shown to the requester. */
export class DownloadedBookError extends Error {}

/**
 * The bytes and a name the uploader recognises: a zip holding one book is
 * unpacked (a zipped fb2 is kept as `.fb2.zip`, which the uploader reads).
 */
export const asDocument = (
  fileName: string,
  contents: Buffer,
): { name: string; contents: Buffer } => {
  const base = fileName.replace(/(\.(fb2|epub|txt|zip))+$/i, '') || 'book';

  if (!isZip(contents)) {
    // A catalog may promise a zip and send the file itself.
    const declared = documentFormatOf(fileName.replace(/\.zip$/i, ''));

    if (!declared || declared === 'fb2.zip') {
      throw new DownloadedBookError('Скачанный файл не похож на книгу');
    }

    return { name: `${base}.${declared}`, contents };
  }

  const declared = documentFormatOf(fileName);

  if (declared === 'epub' || declared === 'fb2.zip') {
    return { name: fileName, contents };
  }

  const books = listZip(contents).filter((entry) => {
    const name = entry.name.split('/').pop() ?? '';
    const format = documentFormatOf(entry.name);

    // macOS adds resource forks next to every packed file.
    return (
      !entry.name.startsWith('__MACOSX/') &&
      !name.startsWith('._') &&
      format !== null &&
      format !== 'fb2.zip'
    );
  });

  if (books.length !== 1) {
    throw new DownloadedBookError(
      books.length === 0
        ? 'В архиве нет книги'
        : 'В архиве несколько книг, выберите другой источник',
    );
  }

  const [entry] = books;

  if (documentFormatOf(entry.name) === 'fb2') {
    return { name: `${base}.fb2.zip`, contents };
  }

  return {
    name: `${base}.${documentFormatOf(entry.name)}`,
    contents: readZipEntry(contents, entry.name),
  };
};
