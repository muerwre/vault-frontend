import type { ShelfLanguage } from '@vault/common/constants';
import type { IBookSearchResult } from '@vault/common/types';
import type { AxiosResponse } from 'axios';

import { API } from '~/constants/api';
import { api, unwrap } from '~/utils/api';

export const apiSearchBooks = (q: string, lang?: ShelfLanguage) =>
  api
    .get<IBookSearchResult>(API.SHELF.SEARCH, { params: { q, lang } })
    .then(unwrap);

/** The message of an error that arrived as a blob, as a file download's does. */
const blobErrorMessage = async (error: unknown): Promise<string | null> => {
  const data = (error as { response?: { data?: unknown } })?.response?.data;

  if (!(data instanceof Blob)) {
    return null;
  }

  try {
    const parsed = JSON.parse(await data.text());
    return parsed?.message || parsed?.error || null;
  } catch {
    return null;
  }
};

/** The file a search result names, fetched by the backend; with the name it gave. */
export const apiDownloadBook = async (token: string) => {
  let response: AxiosResponse<Blob>;

  try {
    response = await api.post<Blob>(
      API.SHELF.DOWNLOAD,
      { token },
      { responseType: 'blob' },
    );
  } catch (error) {
    throw new Error((await blobErrorMessage(error)) ?? 'Не удалось скачать');
  }

  const disposition = String(response.headers['content-disposition'] ?? '');
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];

  return {
    blob: response.data,
    fileName: encoded ? decodeURIComponent(encoded) : 'book',
  };
};
