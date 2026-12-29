import { ReactNode, useCallback } from 'react';

import { SortableImageGrid } from '~/components/sortable/SortableImageGrid';
import { useWindowSize } from '~/hooks/dom/useWindowSize';
import { UploadStatus } from '~/store/uploader/UploaderStore';
import { IFile } from '~/types';
import { useUploaderContext } from '~/utils/context/UploaderContextProvider';

import styles from './styles.module.scss';

interface Props {
  files: IFile[];
  setFiles: (val: IFile[]) => void;
  locked: UploadStatus[];
  trailing?: ReactNode;
  /** Smaller photos: five to a row, three on a tablet. */
  compact?: boolean;
}

const UploadImageGrid = ({
  files,
  setFiles,
  locked,
  trailing,
  compact,
}: Props) => {
  const { isTablet } = useWindowSize();

  const { cancelUpload } = useUploaderContext();

  const onMove = useCallback(
    (newFiles: IFile[]) => {
      setFiles(newFiles.filter((it) => it));
    },
    [setFiles],
  );

  const onDrop = useCallback(
    (id: IFile['id']) => {
      setFiles(files.filter((file) => file && file.id !== id));
    },
    [setFiles, files],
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

  return (
    <SortableImageGrid
      onDelete={onDrop}
      onCancel={cancelUpload}
      onDescriptionChange={onDescriptionChange}
      onSortEnd={onMove}
      items={files}
      locked={locked}
      trailing={trailing}
      className={compact ? styles.compact : undefined}
      size={compact ? undefined : !isTablet ? 220 : (innerWidth - 60) / 2}
    />
  );
};

export { UploadImageGrid };
