import { FC } from 'react';

import { SHELF_SCOPES, ShelfScope } from '@vault/common/constants';
import { observer } from 'mobx-react-lite';

import { InfiniteScroll } from '~/components/common/InfiniteScroll';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { useShelfBooks } from '~/hooks/shelf/useShelfBooks';
import { useShelfRequests } from '~/hooks/shelf/useShelfRequests';
import { useShelfUpload } from '~/hooks/shelf/useShelfUpload';
import { useShelfEvents } from '~/utils/shelf/events';

import { ShelfBookCard } from '../ShelfBookCard';
import { ShelfRequestItem } from '../ShelfRequestItem';
import { ShelfUploadCard } from '../ShelfUploadCard';
import { ShelfUploadFab } from '../ShelfUploadFab';

import styles from './styles.module.scss';

interface Props {
  scope: ShelfScope;
}

/** The viewer's download requests; finished ones refresh the shelf. */
const ShelfRequests: FC<{ onFinished: () => void }> = ({ onFinished }) => {
  const { requests, remove, revalidate } = useShelfRequests(onFinished);

  if (!requests.length) {
    return null;
  }

  return (
    <div className={styles.requests}>
      <h3 className={styles.subtitle}>Загрузки</h3>

      {requests.map((request) => (
        <ShelfRequestItem
          key={request.id}
          request={request}
          onDelete={remove}
          onChanged={revalidate}
        />
      ))}
    </div>
  );
};

/** A shelf list: the viewer's own books, or everyone's published ones. */
const ShelfBooks: FC<Props> = observer(({ scope }) => {
  const { books, isLoading, hasMore, loadMore, prepend, remove, revalidate } =
    useShelfBooks(scope);

  const isMine = scope === SHELF_SCOPES.MINE;
  const upload = useShelfUpload(!isMine, prepend);

  useShelfEvents(revalidate, remove);

  return (
    <div className={styles.wrap}>
      <div className={styles.hint}>
        {isMine
          ? 'Твои книги. Пока не опубликуешь, их видишь только ты.'
          : 'Книги, которыми поделились все. Загруженное сюда сразу опубликовано.'}
      </div>

      {isMine && <ShelfRequests onFinished={revalidate} />}

      {isLoading && (
        <div className={styles.loading}>
          <LoaderCircle size={32} />
        </div>
      )}

      <InfiniteScroll hasMore={hasMore} loadMore={loadMore}>
        <div className={styles.grid}>
          {books.map((book) => (
            <ShelfBookCard key={book.id} book={book} />
          ))}

          {!isLoading && !hasMore && <ShelfUploadCard upload={upload} />}
        </div>
      </InfiniteScroll>

      <ShelfUploadFab upload={upload} />
    </div>
  );
});

export { ShelfBooks };
