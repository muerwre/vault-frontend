import { ReactNode, useMemo } from 'react';

import { observer } from 'mobx-react-lite';

import { ImageUpload } from '~/components/upload/ImageUpload';
import { imagePresets } from '~/constants/urls';
import { UploadStatus } from '~/store/uploader/UploaderStore';
import { IFile } from '~/types';
import { getURL } from '~/utils/dom';

import { SortableGrid } from '../SortableGrid';

type OnSortEnd = (newValue: IFile[]) => void;

interface SortableImageGridProps {
  onSortEnd: OnSortEnd;
  items: IFile[];
  locked: UploadStatus[];
  onDelete: (file_id: IFile['id']) => void;
  onCancel: (id: UploadStatus['id']) => void;
  onDescriptionChange: (file_id: IFile['id'], description: string) => void;
  className?: string;
  trailing?: ReactNode;
  size?: number;
}
const renderItem = observer(
  ({
    item,
    onDelete,
    onDescriptionChange,
  }: {
    item: IFile;
    onDelete: (fileId: number) => void;
    onDescriptionChange: (fileId: number, description: string) => void;
  }) => (
    <ImageUpload
      id={item.id}
      thumb={getURL(item, imagePresets.cover)}
      onDrop={onDelete}
      description={item.metadata?.description}
      onDescriptionChange={onDescriptionChange}
    />
  ),
);

const renderLocked = observer(
  ({
    locked,
    onCancel,
  }: {
    locked: UploadStatus;
    onCancel: (id: UploadStatus['id']) => void;
  }) => (
    <ImageUpload
      id={locked.id}
      thumb={locked.thumbnail}
      onDrop={onCancel}
      progress={locked.progress}
      uploading
    />
  ),
);

const SortableImageGrid = ({
  items,
  locked,
  onDelete,
  onCancel,
  onDescriptionChange,
  className,
  onSortEnd,
  trailing,
  size,
}: SortableImageGridProps) => {
  const props = useMemo(
    () => ({ onDelete, onDescriptionChange }),
    [onDelete, onDescriptionChange],
  );
  const lockedProps = useMemo(() => ({ onCancel }), [onCancel]);

  return (
    <SortableGrid
      items={items}
      locked={locked}
      getID={(it) => it.id}
      getLockedID={(it) => it.id}
      renderItem={renderItem}
      renderItemProps={props}
      renderLocked={renderLocked}
      renderLockedProps={lockedProps}
      onSortEnd={onSortEnd}
      className={className}
      trailing={trailing}
      size={size}
    />
  );
};

export { SortableImageGrid };
