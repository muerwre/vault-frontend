import { FC } from 'react';

import { BookPlusIcon } from 'lucide-react';

import { ArcProgress } from '~/components/common/ArcProgress';
import { DOCUMENT_ACCEPT } from '~/constants/uploads';
import type { ShelfUpload } from '~/hooks/shelf/useShelfUpload';

import styles from './styles.module.scss';

interface Props {
  upload: ShelfUpload;
}

/** Floating upload button, in the place the flow and lab keep theirs. */
const ShelfUploadFab: FC<Props> = ({
  upload: { progress, isUploading, onInput },
}) => (
  <div className={styles.wrap}>
    <label className={styles.button} title="Добавить книгу">
      {isUploading ? (
        <ArcProgress size={32} progress={progress ?? 0} />
      ) : (
        <BookPlusIcon size={26} />
      )}

      {!isUploading && (
        <input type="file" onInput={onInput} accept={DOCUMENT_ACCEPT} />
      )}
    </label>
  </div>
);

export { ShelfUploadFab };
