import { ShelfScope } from '@vault/common/constants';
import type {
  IBookRequest,
  IDocument,
  IDocumentPatch,
  IBookSearchResult,
  IShelfBook,
  IShelfBookList,
  IShelfBookPatch,
} from '@vault/common/types';

import { API } from '~/constants/api';
import { api, unwrap } from '~/utils/api';

export const apiGetShelfBooks = (
  scope: ShelfScope,
  limit: number,
  offset: number,
) =>
  api
    .get<IShelfBookList>(API.SHELF.BOOKS, {
      params: { scope, limit, offset },
    })
    .then(unwrap);

/** Puts an uploaded document on the shelf. */
export const apiCreateShelfBook = (fileId: number, isPublic: boolean) =>
  api
    .post<{ book: IShelfBook }>(API.SHELF.BOOKS, {
      file_id: fileId,
      is_public: isPublic,
    })
    .then(unwrap);

export const apiUpdateShelfBook = (id: number, patch: IShelfBookPatch) =>
  api.patch<{ book: IShelfBook }>(API.SHELF.BOOK(id), patch).then(unwrap);

export const apiDeleteShelfBook = (id: number) =>
  api.delete(API.SHELF.BOOK(id)).then(unwrap);

/** Asks the remote catalogs, so it may take up to a minute. */
export const apiSearchBooks = (q: string) =>
  api.get<IBookSearchResult>(API.SHELF.SEARCH, { params: { q } }).then(unwrap);

/** The viewer's unfinished download requests, newest first. */
export const apiGetBookRequests = () =>
  api.get<{ requests: IBookRequest[] }>(API.SHELF.REQUESTS).then(unwrap);

export const apiCreateBookRequest = (query: string, token: string) =>
  api
    .post<{ request: IBookRequest }>(API.SHELF.REQUESTS, { query, token })
    .then(unwrap);

/** Points a pending or failed request at another release. */
export const apiUpdateBookRequest = (id: number, token: string) =>
  api
    .patch<{ request: IBookRequest }>(API.SHELF.REQUEST(id), { token })
    .then(unwrap);

export const apiDeleteBookRequest = (id: number) =>
  api.delete(API.SHELF.REQUEST(id)).then(unwrap);

export const apiGetShelfGenres = (search: string, exclude: string[]) =>
  api
    .get<{ genres: string[] }>(API.SHELF.GENRES, {
      params: { search, exclude: exclude.join(',') },
    })
    .then(unwrap);

export const apiGetDocument = (id: number) =>
  api.get<{ document: IDocument }>(API.DOCUMENTS.ONE(id)).then(unwrap);

export const apiUpdateDocument = (id: number, patch: IDocumentPatch) =>
  api.patch<{ document: IDocument }>(API.DOCUMENTS.ONE(id), patch).then(unwrap);

/** Copies a comment's document onto the viewer's shelf; returns the copy. */
export const apiShelveDocument = (id: number) =>
  api.post<{ document: IDocument }>(API.DOCUMENTS.SHELF(id)).then(unwrap);

export const apiRetryBookRequest = (id: number) =>
  api.post<{ request: IBookRequest }>(API.SHELF.RETRY(id)).then(unwrap);

export const apiGetShelfStatus = () =>
  api.get<{ search_available: boolean }>(API.SHELF.STATUS).then(unwrap);
