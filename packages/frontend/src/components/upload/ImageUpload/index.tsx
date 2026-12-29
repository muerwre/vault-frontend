import { useCallback } from 'react';

import classNames from 'classnames';
import { XIcon } from 'lucide-react';

import { ArcProgress } from '~/components/common/ArcProgress';

import { ImageDescriptionInput } from './components/ImageDescriptionInput';
import styles from './styles.module.scss';

interface Props<ID> {
  id?: ID;
  thumb?: string;
  progress?: number;
  /** Removes the photo, or cancels it while it is uploading. */
  onDrop?: (id: ID) => void;

  uploading?: boolean;

  description?: string;
  /** Makes the description editable. */
  onDescriptionChange?: (id: ID, description: string) => void;
}

const ImageUpload = <ID extends string | number>({
  thumb,
  progress,
  uploading,
  id,
  onDrop,
  description = '',
  onDescriptionChange,
}: Props<ID>) => {
  const onDropFile = useCallback(() => {
    if (!id || !onDrop) return;
    onDrop(id);
  }, [id, onDrop]);

  const onDescribe = useCallback(
    (value: string) => {
      if (!id || !onDescriptionChange) return;
      onDescriptionChange(id, value);
    },
    [id, onDescriptionChange],
  );

  return (
    <div className={styles.wrap}>
      {id && onDrop && (
        <div
          className={styles.drop}
          onMouseDown={onDropFile}
          title={uploading ? 'Отменить загрузку' : undefined}
        >
          <XIcon size={20} />
        </div>
      )}

      <div className={classNames(styles.thumb_wrap, { uploading: uploading })}>
        {thumb && (
          <div
            className={styles.thumb}
            style={{ backgroundImage: `url("${thumb}")` }}
          />
        )}
        {uploading && (
          <div className={styles.progress}>
            <ArcProgress size={72} progress={progress} />
          </div>
        )}
      </div>

      {onDescriptionChange && !uploading && (
        <ImageDescriptionInput value={description} onChange={onDescribe} />
      )}
    </div>
  );
};

export { ImageUpload };
