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
  className?: string;
  trailing?: ReactNode;
  size?: number;
}
const renderItem = observer(
  ({ item, onDelete }: { item: IFile; onDelete: (fileId: number) => void }) => (
    <ImageUpload
      id={item.id}
      thumb={getURL(item, imagePresets.cover)}
      onDrop={onDelete}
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
  className,
  onSortEnd,
  trailing,
  size,
}: SortableImageGridProps) => {
  const props = useMemo(() => ({ onDelete }), [onDelete]);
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
