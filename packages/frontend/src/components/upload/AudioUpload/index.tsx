import { useCallback } from 'react';

import classNames from 'classnames';
import { XIcon } from 'lucide-react';

import { ArcProgress } from '~/components/common/ArcProgress';

import styles from './styles.module.scss';

interface Props {
  id?: string;
  title?: string;
  progress?: number;
  onDrop?: (file_id: string) => void;

  uploading?: boolean;
}

const AudioUpload = ({ title, progress, uploading, id, onDrop }: Props) => {
  const onDropFile = useCallback(() => {
    if (!id || !onDrop) return;
    onDrop(id);
  }, [id, onDrop]);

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
        {uploading && (
          <div className={styles.progress}>
            <ArcProgress size={40} progress={progress} />
          </div>
        )}
        {title && <div className={styles.title}>{title}</div>}
      </div>
    </div>
  );
};

export { AudioUpload };
