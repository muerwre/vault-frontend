import { useCallback, VFC } from 'react';

import { FrownIcon } from 'lucide-react';
import useSWR from 'swr';

import { apiGetShelfBook } from '~/api/shelf';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { SidebarStack } from '~/components/sidebar/SidebarStack';
import { SidebarStackCard } from '~/components/sidebar/SidebarStackCard';
import { SidebarWrapper } from '~/components/sidebar/SidebarWrapper';
import { API } from '~/constants/api';
import { SidebarName } from '~/constants/sidebar';
import { ShelfBookView } from '~/containers/shelf/ShelfBookView';
import { useAuth } from '~/hooks/auth/useAuth';
import { SidebarComponentProps } from '~/types/sidebar';
import { bookTitle } from '~/utils/shelf';
import { shelfEvents } from '~/utils/shelf/events';

import styles from './styles.module.scss';

interface ShelfBookSidebarProps
  extends SidebarComponentProps<SidebarName.ShelfBook> {
  /** The book's id, as the url carries it. */
  book: string;
}

/** A shelf book, editable by its owner; others only see a published one. */
const ShelfBookSidebar: VFC<ShelfBookSidebarProps> = ({
  book: id,
  onRequestClose,
}) => {
  const { user } = useAuth();
  const { data, error, mutate } = useSWR(
    id ? API.SHELF.BOOK(Number(id)) : null,
    async () => (await apiGetShelfBook(Number(id))).book,
  );

  const onChange = useCallback(
    (next: typeof data) => {
      if (!next) return;
      void mutate(next, false);
      shelfEvents.changed(next);
    },
    [mutate],
  );

  const onDelete = useCallback((deleted: number) => {
    shelfEvents.deleted(deleted);
  }, []);

  return (
    <SidebarWrapper onClose={onRequestClose}>
      <SidebarStack>
        <SidebarStackCard
          headerFeature="close"
          title={data ? bookTitle(data) : 'Книга'}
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
                  book={data}
                  isOwner={data.user.id === user.id}
                  onChange={onChange}
                  onDelete={onDelete}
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
