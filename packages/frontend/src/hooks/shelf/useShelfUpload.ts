import { ChangeEvent, useCallback, useState } from 'react';

import type { IShelfBook } from '@vault/common/types';

import { apiCreateShelfBook } from '~/api/shelf';
import { apiUploadFile } from '~/api/uploads';
import { ERROR_LITERAL, ERRORS } from '~/constants/errors';
import { UploadTarget, UploadType } from '~/constants/uploads';
import { showErrorToast } from '~/utils/errors/showToast';
import { showToastError } from '~/utils/toast';
import { getFileType } from '~/utils/uploader';

/**
 * Uploads a book file and puts it on the viewer's shelf. `progress` is null
 * while idle, so every upload control on the page shows the same upload.
 */
export const useShelfUpload = (
  isPublic: boolean,
  onUploaded: (book: IShelfBook) => void,
) => {
  const [progress, setProgress] = useState<number | null>(null);

  const onInput = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      // lets the same file be picked again
      event.target.value = '';

      if (!file) return;

      if (getFileType(file) !== UploadType.Document) {
        showToastError(ERROR_LITERAL[ERRORS.UNKNOWN_FILE_TYPE]);
        return;
      }

      try {
        setProgress(0);

        const uploaded = await apiUploadFile({
          file,
          target: UploadTarget.Nodes,
          type: UploadType.Document,
          onProgress: ({ loaded, total }) => setProgress(loaded / total),
        });

        const { book } = await apiCreateShelfBook(uploaded.id, isPublic);
        onUploaded(book);
      } catch (error) {
        showErrorToast(error);
      } finally {
        setProgress(null);
      }
    },
    [isPublic, onUploaded],
  );

  return { progress, isUploading: progress !== null, onInput };
};

export type ShelfUpload = ReturnType<typeof useShelfUpload>;
