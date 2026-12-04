import { useCallback, VFC } from 'react';

import type { IDocument } from '@vault/common/types';
import { FrownIcon } from 'lucide-react';
import useSWR from 'swr';

import { apiGetDocument } from '~/api/shelf';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { SidebarStack } from '~/components/sidebar/SidebarStack';
import { SidebarStackCard } from '~/components/sidebar/SidebarStackCard';
import { SidebarWrapper } from '~/components/sidebar/SidebarWrapper';
import { API } from '~/constants/api';
import { SidebarName } from '~/constants/sidebar';
import { ShelfBookView } from '~/containers/shelf/ShelfBookView';
import { SidebarComponentProps } from '~/types/sidebar';
import { shelfEvents } from '~/utils/shelf/events';

import styles from './styles.module.scss';

interface ShelfBookSidebarProps
  extends SidebarComponentProps<SidebarName.ShelfBook> {
  /** The document's file id, as the url carries it. */
  document: string;
}

/** A document from the shelf or a comment, by its file. */
const ShelfBookSidebar: VFC<ShelfBookSidebarProps> = ({
  document: id,
  onRequestClose,
  openSidebar,
}) => {
  const { data, error, mutate } = useSWR(
    id ? API.DOCUMENTS.ONE(Number(id)) : null,
    async () => (await apiGetDocument(Number(id))).document,
  );

  const onChange = useCallback(
    (next: IDocument) => {
      if (next.id === data?.id) {
        void mutate(next, false);
      }

      shelfEvents.changed();
    },
    [mutate, data?.id],
  );

  const onDelete = useCallback((bookId: number) => {
    shelfEvents.deleted(bookId);
  }, []);

  const onOpen = useCallback(
    (next: number) =>
      openSidebar(SidebarName.ShelfBook, { document: String(next) }),
    [openSidebar],
  );

  return (
    <SidebarWrapper onClose={onRequestClose}>
      <SidebarStack>
        <SidebarStackCard
          headerFeature="close"
          title={data?.title ?? 'Книга'}
          onBackPress={onRequestClose}
        >
          <div className={styles.wrap}>
            <div className={styles.content}>
              {!data && !error && (
                <div className={styles.center}>
                  <LoaderCircle size={32} />
                </div>
              )}

              {!!error && (
                <div className={styles.center}>
                  <FrownIcon size={80} />
                  <div>Книга не найдена</div>
                </div>
              )}

              {!!data && (
                <ShelfBookView
                  key={data.id}
                  document={data}
                  onChange={onChange}
                  onDelete={onDelete}
                  onOpen={onOpen}
                  onRequestClose={onRequestClose}
                />
              )}
            </div>
          </div>
        </SidebarStackCard>
      </SidebarStack>
    </SidebarWrapper>
  );
};

export { ShelfBookSidebar };
