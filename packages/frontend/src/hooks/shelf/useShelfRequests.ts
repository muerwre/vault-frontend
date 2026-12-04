import { useCallback, useEffect, useRef } from 'react';

import { BOOK_REQUEST_STATUSES } from '@vault/common/constants';
import type { IBookRequest } from '@vault/common/types';
import useSWR, { useSWRConfig } from 'swr';

import { apiDeleteBookRequest, apiGetBookRequests } from '~/api/shelf';
import { API } from '~/constants/api';
import { useAuth } from '~/hooks/auth/useAuth';

const POLL_MS = 5_000;

/** Per viewer, so one user's requests never show up for the next. */
export const getShelfRequestsKey = (userId?: number) =>
  userId ? JSON.stringify({ url: API.SHELF.REQUESTS, userId }) : null;

const isActive = (request: IBookRequest) =>
  request.status === BOOK_REQUEST_STATUSES.PENDING ||
  request.status === BOOK_REQUEST_STATUSES.DOWNLOADING;

/**
 * The viewer's unfinished download requests, polled while any is still
 * waiting or downloading. `onFinished` runs when a request leaves the list.
 */
export const useShelfRequests = (onFinished?: () => void) => {
  const { isUser, user } = useAuth();

  const { data, mutate } = useSWR(
    getShelfRequestsKey(isUser ? user.id : undefined),
    async () => (await apiGetBookRequests()).requests,
    {
      refreshInterval: (latest) => (latest?.some(isActive) ? POLL_MS : 0),
    },
  );

  const seen = useRef<number[] | null>(null);

  useEffect(() => {
    if (!data) return;

    const ids = data.map((it) => it.id);
    const gone = seen.current?.some((id) => !ids.includes(id));
    seen.current = ids;

    if (gone) {
      onFinished?.();
    }
  }, [data, onFinished]);

  const remove = useCallback(
    async (id: number) => {
      await apiDeleteBookRequest(id);
      // forget it first, so a deleted request isn't taken for a finished one
      seen.current = seen.current?.filter((it) => it !== id) ?? null;
      await mutate((list) => list?.filter((it) => it.id !== id), false);
    },
    [mutate],
  );

  return { requests: data ?? [], remove, revalidate: mutate };
};

/** Refetches the viewer's requests from anywhere, e.g. a dialog. */
export const useRevalidateShelfRequests = () => {
  const { mutate } = useSWRConfig();
  const { isUser, user } = useAuth();

  return useCallback(() => {
    const key = getShelfRequestsKey(isUser ? user.id : undefined);
    return key ? mutate(key) : Promise.resolve();
  }, [mutate, isUser, user.id]);
};
