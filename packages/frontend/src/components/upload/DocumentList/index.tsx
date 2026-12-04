import { FC, useCallback } from 'react';

import { DocumentCard } from '~/components/upload/DocumentCard';
import { SidebarName } from '~/constants/sidebar';
import { useAuth } from '~/hooks/auth/useAuth';
import { IFile } from '~/types';
import { useSidebar } from '~/utils/providers/SidebarProvider';

import styles from './styles.module.scss';

type Props = {
  files: IFile[];
};

/** Documents of a posted comment; members open each in the book sidebar. */
const DocumentList: FC<Props> = ({ files }) => {
  const { isUser } = useAuth();
  const { open } = useSidebar();

  const onOpen = useCallback(
    (file: IFile) => open(SidebarName.ShelfBook, { document: String(file.id) }),
    [open],
  );

  return (
    <div className={styles.list}>
      {files.map((file) => (
        <DocumentCard
          key={file.id}
          file={file}
          onOpen={isUser ? onOpen : undefined}
        />
      ))}
    </div>
  );
};

export { DocumentList };
