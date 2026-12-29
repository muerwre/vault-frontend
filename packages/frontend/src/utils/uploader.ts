import { documentFormatOf } from '@vault/common/constants';

import { FILE_MIMES, UploadType } from '~/constants/uploads';
import { isMimeOfImage } from '~/utils/validators';

/** if file is image, returns data-uri of thumbnail */
export const uploadGetThumb = async (file) => {
  if (!file.type || !isMimeOfImage(file.type)) return '';

  return new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result?.toString() || '');
    reader.readAsDataURL(file);
  });
};

/** UploadType of a file, by its mime, or by its name for documents. */
export const getFileType = (file: File): UploadType | undefined =>
  ((file.type &&
    Object.keys(FILE_MIMES).find((mime) =>
      FILE_MIMES[mime].includes(file.type),
    )) as UploadType) ||
  (documentFormatOf(file.name) ? UploadType.Document : undefined);

/** getImageFromPaste returns any images from paste event */
export const getImageFromPaste = (
  event: ClipboardEvent,
): Promise<File | undefined> => {
  const items = event.clipboardData?.items;

  return new Promise((resolve) => {
    for (const index in items) {
      const item = items[index];

      if (item.kind === 'file' && item.type.match(/^image\//)) {
        const blob = item.getAsFile();
        const reader = new FileReader();
        const type = item.type;

        reader.onload = function (e) {
          if (!e.target?.result) {
            return;
          }

          resolve(
            new File([e.target?.result], 'paste.png', {
              type,
              lastModified: new Date().getTime(),
            }),
          );
        };

        reader.readAsArrayBuffer(blob);
      }
    }

    // resolve(undefined);
  });
};

/**
 * A document's file name as people should see it: without the extension, and
 * without the `-<unix seconds>` stamp the server adds to every stored name.
 */
export const documentDisplayName = (name: string): string => {
  const format = documentFormatOf(name);
  const base = format ? name.slice(0, -(format.length + 1)) : name;

  return base.replace(/-\d{9,}$/, '');
};

/** `1.4 МБ`, `320 КБ`: a file's size as people read it. */
export const formatFileSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`;
