import { ReactNode, useCallback } from 'react';

import { SortableAudioGrid } from '~/components/sortable/SortableAudioGrid';
import { UploadStatus } from '~/store/uploader/UploaderStore';
import { IFile } from '~/types';
import { useUploaderContext } from '~/utils/context/UploaderContextProvider';

interface Props {
  files: IFile[];
  setFiles: (val: IFile[]) => void;
  locked: UploadStatus[];
  trailing?: ReactNode;
  /** Songs joined into one ridged list, like a post's player. */
  outlined?: boolean;
}

const UploadAudioGrid = ({
  files,
  setFiles,
  locked,
  trailing,
  outlined,
}: Props) => {
  const { cancelUpload } = useUploaderContext();

  const onMove = useCallback(
    (newFiles: IFile[]) => {
      setFiles(newFiles);
    },
    [setFiles],
  );

  const onDrop = useCallback(
    (remove_id: IFile['id']) => {
      setFiles(files.filter((file) => file && file.id !== remove_id));
    },
    [setFiles, files],
  );

  const onTitleChange = useCallback(
    (changeId: IFile['id'], title: string) => {
      setFiles(
        files.map((file) =>
          file && file.id === changeId
            ? { ...file, metadata: { ...file.metadata, title } }
            : file,
        ),
      );
    },
    [setFiles, files],
  );

  return (
    <SortableAudioGrid
      onDelete={onDrop}
      onCancel={cancelUpload}
      onTitleChange={onTitleChange}
      onSortEnd={onMove}
      items={files}
      locked={locked}
      trailing={trailing}
      outlined={outlined}
    />
  );
};

export { UploadAudioGrid };
