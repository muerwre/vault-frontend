import { useCallback, useMemo } from 'react';

import { ShelfScope } from '@vault/common/constants';
import type { IShelfBook, IShelfBookList } from '@vault/common/types';
import useSWRInfinite from 'swr/infinite';

import { apiGetShelfBooks } from '~/api/shelf';
import { API } from '~/constants/api';
import { useAuth } from '~/hooks/auth/useAuth';
import { flatten, uniqBy } from '~/utils/ramda';

const PAGE_SIZE = 20;

/**
 * One page of a shelf list, per viewer, scope and offset. Whether another page
 * exists is the server's total, not the length of a page edited in the cache.
 */
const getKey =
  (scope: ShelfScope, userId?: number) =>
  (index: number, prev: IShelfBookList | null) => {
    if (!userId) return null;
    if (index > 0 && (!prev || index * PAGE_SIZE >= prev.count)) return null;

    return JSON.stringify({
      url: API.SHELF.BOOKS,
      userId,
      scope,
      offset: index * PAGE_SIZE,
    });
  };

export const useShelfBooks = (scope: ShelfScope) => {
  const { isUser, user } = useAuth();
  const userId = isUser ? user.id : undefined;

  const { data, error, isValidating, size, setSize, mutate } = useSWRInfinite(
    getKey(scope, userId),
    async (key: string) => {
      const { offset } = JSON.parse(key);

      return apiGetShelfBooks(scope, PAGE_SIZE, offset);
    },
    { dedupingInterval: 300 },
  );

  const books = useMemo(
    () =>
      uniqBy(
        (it: IShelfBook) => it.id,
        flatten((data || []).map((page) => page.books)),
      ),
    [data],
  );

  const total = data?.[data.length - 1]?.count ?? 0;
  const hasMore = !!data && data.length === size && size * PAGE_SIZE < total;
  const loadMore = useCallback(() => setSize(size + 1), [setSize, size]);

  const prepend = useCallback(
    (book: IShelfBook) =>
      mutate(
        (pages) =>
          pages?.length
            ? [
                {
                  books: [book, ...pages[0].books],
                  count: pages[0].count + 1,
                },
                ...pages.slice(1).map((page) => ({
                  ...page,
                  count: page.count + 1,
                })),
              ]
            : [{ books: [book], count: 1 }],
        false,
      ),
    [mutate],
  );

  const replace = useCallback(
    (book: IShelfBook) =>
      mutate(
        (pages) =>
          pages?.map((page) => ({
            ...page,
            books: page.books.map((it) => (it.id === book.id ? book : it)),
          })),
        false,
      ),
    [mutate],
  );

  /** Drops the book at once, then refetches: later pages shifted by one. */
  const remove = useCallback(
    (id: number) =>
      mutate(
        (pages) =>
          pages?.map((page) => ({
            ...page,
            books: page.books.filter((it) => it.id !== id),
          })),
        true,
      ),
    [mutate],
  );

  const revalidate = useCallback(() => mutate(), [mutate]);

  return {
    books,
    isLoading: !data && !error,
    isValidating,
    hasMore,
    loadMore,
    prepend,
    replace,
    remove,
    revalidate,
  };
};
