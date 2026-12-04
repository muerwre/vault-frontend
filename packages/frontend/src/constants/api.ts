import { IComment, INode, ITag } from '~/types';
import { OAuthProvider } from '~/types/auth';
import { CONFIG } from '~/utils/config';

export const API = {
  BASE: CONFIG.apiHost,
  FEATURES: '/features',
  REGISTRATION: {
    REQUEST: '/auth/register',
    CODE: (code: string) => `/auth/register/${code}`,
  },
  ADMIN: {
    USERS: '/admin/users',
    USER: (id: number) => `/admin/users/${id}`,
    REGISTRATIONS: '/admin/registrations',
    REGISTRATION_ACTION: (
      id: number,
      action: 'approve' | 'reject' | 'resend',
    ) => `/admin/registrations/${id}/${action}`,
    MEDIA_SUMMARY: '/admin/media/summary',
    MEDIA_JOBS: '/admin/media/jobs',
    MEDIA_JOB_RETRY: (id: number) => `/admin/media/jobs/${id}/retry`,
    MEDIA_ITEM_RELEASE: (id: number) => `/admin/media/items/${id}/release`,
    MEDIA_ITEM_SKIP: (id: number) => `/admin/media/items/${id}/skip`,
    MEDIA_ITEM_UNSKIP: (id: number) => `/admin/media/items/${id}/unskip`,
    BOOK_FETCHERS: '/admin/book-fetchers',
    BOOK_FETCHER: (type: string) => `/admin/book-fetchers/${type}`,
    BOOK_FETCHER_TEST: (type: string) => `/admin/book-fetchers/${type}/test`,
  },
  USER: {
    LOGIN: '/auth',
    OAUTH_WINDOW: (provider: OAuthProvider) =>
      `${CONFIG.apiHost}oauth/${provider}/redirect/`,
    ME: '/auth',
    UPDATE_PHOTO: '/auth/photo',
    UPDATE_COVER: '/auth/cover',
    PROFILE: (username: string) => `/users/${username}`,
    NODES: (username: string) => `/users/${username}/nodes`,
    MESSAGES: (username: string) => `/users/${username}/messages`,
    MESSAGE_SEND: (username: string) => `/users/${username}/messages`,
    MESSAGE_DELETE: (username: string, id: number) =>
      `/users/${username}/messages/${id}`,
    GET_UPDATES: '/auth/updates',
    REQUEST_CODE: (code?: string) => `/auth/restore/${code || ''}`,
    UPLOAD: (target, type) => `/upload/${target}/${type}`,

    GET_SOCIALS: '/oauth',
    DROP_SOCIAL: (provider, id) => `/oauth/${provider}/${id}`,
    ATTACH_SOCIAL: '/oauth',
    LOGIN_WITH_SOCIAL: '/oauth',
    ATTACH_TELEGRAM: '/oauth/telegram/attach',
  },
  NODES: {
    SAVE: '/nodes/',
    LIST: '/nodes/',
    GET: (id: number | string) => `/nodes/${id}`,
    DELETE: (id: INode['id']) => `/nodes/${id}`,
    LIKE: (id: INode['id']) => `/nodes/${id}/like`,
    HEROIC: (id: INode['id']) => `/nodes/${id}/heroic`,
    PIN: (id: INode['id']) => `/nodes/${id}/pin`,
    SET_CELL_VIEW: (id: INode['id']) => `/nodes/${id}/cell-view`,
    SET_PROFILE_CELL_VIEW: (id: INode['id']) =>
      `/nodes/${id}/profile-cell-view`,
    RELATED: (id: INode['id']) => `/nodes/${id}/related`,

    UPDATE_TAGS: (id: INode['id']) => `/nodes/${id}/tags`,
    DELETE_TAG: (id: INode['id'], tagId: ITag['ID']) =>
      `/nodes/${id}/tags/${tagId}`,

    COMMENT: (id: INode['id'] | string) => `/nodes/${id}/comments`,
    COMMENT_LIKES: (id: INode['id'] | string, cid: number) =>
      `/nodes/${id}/comments/${cid}/likes`,
    LOCK_COMMENT: (id: INode['id'], comment_id: IComment['id']) =>
      `/nodes/${id}/comments/${comment_id}`,
  },
  SEARCH: {
    NODES: '/search/nodes',
  },
  EMBED: {
    YOUTUBE: '/meta/youtube',
  },
  BORIS: {
    GET_BACKEND_STATS: '/stats/',
    GITHUB_ISSUES: 'https://api.github.com/repos/muerwre/vault-frontend/issues',
  },
  TAG: {
    NODES: '/tags/nodes',
    AUTOCOMPLETE: '/tags/autocomplete',
  },
  LAB: {
    NODES: '/nodes/lab',
    STATS: '/nodes/lab/stats',
    UPDATES: '/nodes/lab/updates',
  },
  DOCUMENTS: {
    ONE: (id: number) => `/documents/${id}`,
    SHELF: (id: number) => `/documents/${id}/shelf`,
  },
  SHELF: {
    GENRES: '/shelf/genres',
    BOOKS: '/shelf/books',
    BOOK: (id: number) => `/shelf/books/${id}`,
    SEARCH: '/shelf/search',
    REQUESTS: '/shelf/requests',
    REQUEST: (id: number) => `/shelf/requests/${id}`,
    RETRY: (id: number) => `/shelf/requests/${id}/retry`,
    STATUS: '/shelf/status',
  },
  NOTIFICATIONS: {
    LIST: '/notifications/',
    SETTINGS: '/notifications/settings',
  },
};
