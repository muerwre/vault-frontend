import { useCallback } from 'react';

import { SortableAudioGrid } from '~/components/sortable/SortableAudioGrid';
import { SortableDocumentList } from '~/components/sortable/SortableDocumentList';
import { SortableImageGrid } from '~/components/sortable/SortableImageGrid';
import { IFile } from '~/types';
import { useUploaderContext } from '~/utils/context/UploaderContextProvider';

import styles from './styles.module.scss';

const CommentFormAttaches = () => {
  const {
    files,
    pendingImages,
    pendingAudios,
    filesAudios,
    filesImages,
    filesDocuments,
    pendingDocuments,
    setImages,
    setAudios,
    setDocuments,
    setFiles,
    cancelUpload,
  } = useUploaderContext();

  const hasImageAttaches = filesImages.length > 0 || pendingImages.length > 0;
  const hasAudioAttaches = filesAudios.length > 0 || pendingAudios.length > 0;
  const hasDocumentAttaches =
    filesDocuments.length > 0 || pendingDocuments.length > 0;
  const hasAttaches =
    hasImageAttaches || hasAudioAttaches || hasDocumentAttaches;

  const onImageMove = useCallback(
    (newFiles: IFile[]) => setImages(newFiles.filter((it) => it)),
    [setImages],
  );

  const onAudioMove = useCallback(
    (newFiles: IFile[]) => setAudios(newFiles),
    [setAudios],
  );

  const onDocumentMove = useCallback(
    (newFiles: IFile[]) => setDocuments(newFiles),
    [setDocuments],
  );

  const onFileDelete = useCallback(
    (fileId: IFile['id']) => {
      setFiles(files.filter((file) => file.id !== fileId));
    },
    [files, setFiles],
  );

  const onDescriptionChange = useCallback(
    (fileId: IFile['id'], description: string) => {
      setFiles(
        files.map((file) =>
          file.id === fileId
            ? { ...file, metadata: { ...file.metadata, description } }
            : file,
        ),
      );
    },
    [files, setFiles],
  );

  const onAudioTitleChange = useCallback(
    (fileId: IFile['id'], title: string) => {
      setFiles(
        files.map((file) =>
          file.id === fileId
            ? { ...file, metadata: { ...file.metadata, title } }
            : file,
        ),
      );
    },
    [files, setFiles],
  );

  const onDocumentChange = useCallback(
    (
      fileId: IFile['id'],
      changes: { document_title?: string; document_author?: string },
    ) => {
      setFiles(
        files.map((file) =>
          file.id === fileId
            ? { ...file, metadata: { ...file.metadata, ...changes } }
            : file,
        ),
      );
    },
    [files, setFiles],
  );

  if (!hasAttaches) return null;

  return (
    <div className={styles.attaches}>
      {hasImageAttaches && (
        <SortableImageGrid
          onDelete={onFileDelete}
          onCancel={cancelUpload}
          onDescriptionChange={onDescriptionChange}
          onSortEnd={onImageMove}
          items={filesImages}
          locked={pendingImages}
          size={160}
        />
      )}

      {hasAudioAttaches && (
        <SortableAudioGrid
          items={filesAudios}
          onDelete={onFileDelete}
          onCancel={cancelUpload}
          onTitleChange={onAudioTitleChange}
          onSortEnd={onAudioMove}
          locked={pendingAudios}
        />
      )}

      {hasDocumentAttaches && (
        <div className={styles.documents}>
          <SortableDocumentList
            items={filesDocuments}
            locked={pendingDocuments}
            onSortEnd={onDocumentMove}
            onDelete={onFileDelete}
            onCancel={cancelUpload}
            onChange={onDocumentChange}
          />
        </div>
      )}
    </div>
  );
};

export { CommentFormAttaches };
