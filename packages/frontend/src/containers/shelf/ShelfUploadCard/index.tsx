import { FC } from 'react';

import { PlusIcon } from 'lucide-react';

import { ArcProgress } from '~/components/common/ArcProgress';
import { DOCUMENT_ACCEPT } from '~/constants/uploads';
import type { ShelfUpload } from '~/hooks/shelf/useShelfUpload';

import styles from './styles.module.scss';

interface Props {
  upload: ShelfUpload;
}

/** The last place on the shelf: picks a book file to upload. */
const ShelfUploadCard: FC<Props> = ({
  upload: { progress, isUploading, onInput },
}) => (
  <label className={styles.card}>
    <div className={styles.cover}>
      {isUploading ? (
        <ArcProgress size={48} progress={progress ?? 0} />
      ) : (
        <PlusIcon size={40} />
      )}
    </div>

    <div className={styles.title}>
      {isUploading
        ? `Загрузка ${Math.round((progress ?? 0) * 100)}%`
        : 'Добавить книгу'}
    </div>

    <div className={styles.hint}>fb2, fb2.zip, epub, txt</div>

    {!isUploading && (
      <input type="file" onInput={onInput} accept={DOCUMENT_ACCEPT} />
    )}
  </label>
);

export { ShelfUploadCard };
