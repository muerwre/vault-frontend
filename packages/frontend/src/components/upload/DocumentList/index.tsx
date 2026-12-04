import { FC } from 'react';

import { DocumentCard } from '~/components/upload/DocumentCard';
import { IFile } from '~/types';

import styles from './styles.module.scss';

type Props = {
  files: IFile[];
};

/** Documents of a posted comment, each a download link. */
const DocumentList: FC<Props> = ({ files }) => (
  <div className={styles.list}>
    {files.map((file) => (
      <DocumentCard key={file.id} file={file} />
    ))}
  </div>
);

export { DocumentList };
