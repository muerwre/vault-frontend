import { useMemo } from 'react';

import { DocumentCard } from '~/components/upload/DocumentCard';
import { UploadStatus } from '~/store/uploader/UploaderStore';
import { IFile } from '~/types';

import { SortableGrid } from '../SortableGrid';

import styles from './styles.module.scss';

type DocumentChanges = { document_title?: string; document_author?: string };

interface SortableDocumentListProps {
  items: IFile[];
  locked: UploadStatus[];
  onSortEnd: (newValue: IFile[]) => void;
  onDelete: (id: IFile['id']) => void;
  onCancel: (id: UploadStatus['id']) => void;
  onChange: (id: IFile['id'], changes: DocumentChanges) => void;
}

const renderItem = ({
  item,
  onDelete,
  onChange,
}: {
  item: IFile;
  onDelete: (id: IFile['id']) => void;
  onChange: (id: IFile['id'], changes: DocumentChanges) => void;
}) => <DocumentCard file={item} onDelete={onDelete} onChange={onChange} />;

const renderLocked = ({
  locked,
  onCancel,
}: {
  locked: UploadStatus;
  onCancel: (id: UploadStatus['id']) => void;
}) => (
  <DocumentCard
    name={locked.name}
    progress={locked.progress}
    onCancel={() => onCancel(locked.id)}
  />
);

/** Documents being attached, laid out as in a comment and reordered by dragging. */
const SortableDocumentList = ({
  items,
  locked,
  onSortEnd,
  onDelete,
  onCancel,
  onChange,
}: SortableDocumentListProps) => {
  const renderItemProps = useMemo(
    () => ({ onDelete, onChange }),
    [onDelete, onChange],
  );
  const renderLockedProps = useMemo(() => ({ onCancel }), [onCancel]);

  return (
    <SortableGrid
      items={items}
      locked={locked}
      getID={(it) => it.id}
      getLockedID={(it) => it.id}
      renderItem={renderItem}
      renderItemProps={renderItemProps}
      renderLocked={renderLocked}
      renderLockedProps={renderLockedProps}
      onSortEnd={onSortEnd}
      size={240}
      className={styles.grid}
    />
  );
};

export { SortableDocumentList };
