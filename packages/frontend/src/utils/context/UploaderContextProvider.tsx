import { createContext, PropsWithChildren, useContext } from 'react';

import { EMPTY_FILE } from '~/constants/uploads';
import { useUploader } from '~/hooks/data/useUploader';
import { IFile } from '~/types';

export type Uploader = ReturnType<typeof useUploader>;

const UploaderContext = createContext<Uploader>({
  files: [],
  filesAudios: [],
  filesImages: [],
  filesDocuments: [],
  uploadFile: async () => EMPTY_FILE,
  uploadFiles: async () => {},
  cancelUpload: () => {},
  cancelAll: () => {},
  pending: {},
  pendingAudios: [],
  pendingImages: [],
  pendingDocuments: [],
  isUploading: false,
  setFiles: (files: IFile[]) => files,
  setImages: (files: IFile[]) => files,
  setAudios: (files: IFile[]) => files,
  setDocuments: (files: IFile[]) => files,
});

export const UploaderContextProvider = ({
  value,
  children,
}: PropsWithChildren<{
  value: Uploader;
  children;
}>) => (
  <UploaderContext.Provider value={value}>{children}</UploaderContext.Provider>
);

export const useUploaderContext = () => useContext(UploaderContext);
