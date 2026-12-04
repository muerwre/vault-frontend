import { FC, useCallback } from 'react';

import type { IBookFetcher } from '@vault/common/types';
import useSWR from 'swr';

import { apiGetBookFetchers } from '~/api/admin';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { API } from '~/constants/api';
import { getErrorMessage } from '~/utils/errors/getErrorMessage';

import { BookFetcherCard } from './components/BookFetcherCard';
import styles from './styles.module.scss';

/** The catalogs the shelf searches and downloads from, and their settings. */
const AdminBookFetchers: FC = () => {
  const { data, error, mutate } = useSWR(API.ADMIN.BOOK_FETCHERS, async () => {
    const result = await apiGetBookFetchers();
    return result.fetchers;
  });

  const onSaved = useCallback(
    (fetcher: IBookFetcher) =>
      mutate(
        (list) => list?.map((it) => (it.type === fetcher.type ? fetcher : it)),
        false,
      ),
    [mutate],
  );

  return (
    <div className={styles.wrap}>
      <h2 className={styles.title}>Книжные источники</h2>

      <div className={styles.muted}>
        Каталоги, в которых шелф ищет и откуда скачивает книги. Поиск идёт по
        всем включённым.
      </div>

      {!!error && (
        <div className={styles.muted}>
          Сервис книжных источников не отвечает: {getErrorMessage(error)}
        </div>
      )}

      {!data && !error && (
        <div className={styles.loading}>
          <LoaderCircle size={32} />
        </div>
      )}

      {data?.map((fetcher) => (
        <BookFetcherCard
          key={fetcher.type}
          fetcher={fetcher}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
};

export { AdminBookFetchers };
