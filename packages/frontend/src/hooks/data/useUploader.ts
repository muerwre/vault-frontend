import { useCallback, useRef } from 'react';

import { useLocalObservable } from 'mobx-react-lite';
import uuid from 'uuid4';

import { apiUploadFile } from '~/api/uploads';
import {
  COMMENT_UPLOAD_TYPES,
  DEFAULT_UPLOAD_TYPES,
  UploadSubject,
  UploadTarget,
} from '~/constants/uploads';
import { UploaderStore } from '~/store/uploader/UploaderStore';
import { IFile, IUploadProgressHandler, UUID } from '~/types';
import { useUploadsTracker } from '~/utils/context/UploadsTrackerProvider';
import { showErrorToast } from '~/utils/errors/showToast';
import { keys } from '~/utils/ramda';

export const useUploader = (
  subject: UploadSubject,
  target: UploadTarget,
  initialFiles?: IFile[],
) => {
  const store = useLocalObservable(
    () =>
      new UploaderStore(
        initialFiles,
        target === UploadTarget.Comments
          ? COMMENT_UPLOAD_TYPES
          : DEFAULT_UPLOAD_TYPES,
      ),
  );

  const { track } = useUploadsTracker();
  const controllers = useRef(new Map<UUID, AbortController>());

  const sendFile = useCallback(
    async (file: File) => {
      const id = uuid();
      const controller = new AbortController();
      const { signal } = controller;

      controllers.current.set(id, controller);

      try {
        const pending = await store.addPending(id, file);
        // total is absent when the size is unknown; ProgressEvent reported 0.
        const onProgress: IUploadProgressHandler = ({ loaded, total }) =>
          store.updateProgress(id, loaded, total ?? 0);
        const result = await apiUploadFile({
          file,
          target,
          type: pending.type,
          onProgress,
          signal,
        });

        // cancelled just as the answer came
        if (signal.aborted) {
          return;
        }

        store.removePending(id);
        store.addFile(result);

        return result;
      } catch (error) {
        store.removePending(id);

        if (!signal.aborted) {
          showErrorToast(error);
        }
      } finally {
        controllers.current.delete(id);
      }
    },
    [store, target],
  );

  const uploadFile = useCallback(
    (file: File) => track(sendFile(file)),
    [track, sendFile],
  );

  /** Stops a pending upload; the server drops what it got of the file. */
  const cancelUpload = useCallback(
    (id: UUID) => {
      controllers.current.get(id)?.abort();
      store.removePending(id);
    },
    [store],
  );

  const cancelAll = useCallback(
    () => Array.from(controllers.current.keys()).forEach(cancelUpload),
    [cancelUpload],
  );

  const uploadFiles = useCallback(
    async (files: File[]) => {
      await Promise.any(files.map((file) => uploadFile(file)));
    },
    [uploadFile],
  );

  const isUploading = keys(store.pending).length > 0;

  return {
    uploadFile,
    uploadFiles,
    cancelUpload,
    cancelAll,
    files: store.files,
    filesImages: store.filesImages,
    filesAudios: store.filesAudios,
    filesDocuments: store.filesDocuments,
    pending: store.pending,
    pendingImages: store.pendingImages,
    pendingAudios: store.pendingAudios,
    pendingDocuments: store.pendingDocuments,
    isUploading,
    setFiles: store.setFiles,
    setImages: store.setImages,
    setAudios: store.setAudios,
    setDocuments: store.setDocuments,
  };
};
