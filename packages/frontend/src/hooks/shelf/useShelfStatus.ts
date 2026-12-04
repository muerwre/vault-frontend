import useSWR from 'swr';

import { apiGetShelfStatus } from '~/api/shelf';
import { API } from '~/constants/api';

/** Whether Find can work: the book fetcher answers and some catalog does. */
export const useShelfStatus = () => {
  const { data } = useSWR(API.SHELF.STATUS, apiGetShelfStatus, {
    refreshInterval: 60_000,
  });

  return {
    /** Undefined until known; Find stays hidden meanwhile. */
    searchAvailable: data?.search_available,
  };
};
