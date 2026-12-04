import type { IBookFetcherField } from '../types/shelf';

import { BOOK_FETCHER_TYPES, type BookFetcherType } from './shelf';

/** Formats the shelf stores, best first. A catalog offers nothing else. */
export const SHELF_FORMATS = ['fb2', 'epub', 'txt'] as const;

export type ShelfFormat = (typeof SHELF_FORMATS)[number];

export const isShelfFormat = (value: unknown): value is ShelfFormat =>
  typeof value === 'string' &&
  (SHELF_FORMATS as readonly string[]).includes(value);

/** What the admin page and the backend know of a catalog without asking the fetcher. */
export interface BookFetcherDescriptor {
  type: BookFetcherType;
  label: string;
  /** Prefilled for a fresh install. */
  defaultAddresses: string[];
  addressHint: string;
  multipleAddresses: boolean;
  usesCredential: boolean;
  settingsFields: IBookFetcherField[];
}

export const BOOK_FETCHER_DESCRIPTORS: Record<
  BookFetcherType,
  BookFetcherDescriptor
> = {
  [BOOK_FETCHER_TYPES.INPX_WEB]: {
    type: BOOK_FETCHER_TYPES.INPX_WEB,
    label: 'books.vault48.org',
    defaultAddresses: ['https://books.vault48.org'],
    addressHint: 'Адрес inpx-web без пути OPDS',
    multipleAddresses: false,
    usesCredential: true,
    settingsFields: [
      {
        key: 'opdsRoot',
        type: 'string',
        label: 'Путь OPDS',
        hint: 'Настройка opds.root в inpx-web, обычно /opds',
        default: '/opds',
      },
      {
        key: 'downloadCompressed',
        type: 'boolean',
        label: 'Скачивать сжатую копию',
        hint: 'Меньше по размеру; архив распаковывается после загрузки',
        default: true,
      },
    ],
  },
  [BOOK_FETCHER_TYPES.FLIBUSTA]: {
    type: BOOK_FETCHER_TYPES.FLIBUSTA,
    label: 'Флибуста',
    defaultAddresses: ['https://flibusta.is', 'https://flibusta.site'],
    addressHint:
      'Зеркала без пути OPDS, через запятую: https://flibusta.is, https://flibusta.site',
    multipleAddresses: true,
    usesCredential: false,
    settingsFields: [
      {
        key: 'opdsRoot',
        type: 'string',
        label: 'Путь OPDS',
        hint: 'Обычно /opds',
        default: '/opds',
      },
      {
        key: 'formats',
        type: 'string',
        label: 'Форматы по порядку предпочтения',
        hint: `Через запятую, из ${SHELF_FORMATS.join(', ')}. Флибуста хранит fb2, остальное конвертирует на лету и часто не успевает.`,
        default: 'fb2,epub',
      },
    ],
  },
  [BOOK_FETCHER_TYPES.LIBGEN]: {
    type: BOOK_FETCHER_TYPES.LIBGEN,
    label: 'LibGen',
    defaultAddresses: [
      'https://libgen.li',
      'https://libgen.vg',
      'https://libgen.la',
      'https://libgen.bz',
    ],
    addressHint:
      'Зеркала LibGen+ (с поиском index.php), через запятую: https://libgen.li, https://libgen.vg',
    multipleAddresses: true,
    usesCredential: false,
    settingsFields: [
      {
        key: 'userAgent',
        type: 'string',
        label: 'User-Agent',
        hint: 'Что отправлять в заголовке User-Agent; пусто — Vault',
        default: '',
      },
      {
        key: 'topics',
        type: 'string',
        label: 'Разделы',
        hint: 'l — нон-фикшн, f — художественная литература; через запятую',
        default: 'l,f',
      },
    ],
  },
};

/** Settings a catalog starts with, before an admin changes any. */
export const defaultFetcherSettings = (
  type: BookFetcherType,
): Record<string, string | boolean> =>
  Object.fromEntries(
    BOOK_FETCHER_DESCRIPTORS[type].settingsFields.map((field) => [
      field.key,
      field.default,
    ]),
  );

export const isBookFetcherType = (value: unknown): value is BookFetcherType =>
  typeof value === 'string' &&
  Object.prototype.hasOwnProperty.call(BOOK_FETCHER_DESCRIPTORS, value);

/**
 * Names one release of one catalog. Reports about a download carry it, so a
 * report about a release the requester has since replaced is ignored.
 */
export const bookReleaseKey = (
  fetcher: string,
  release: { guid: string; address?: string },
): string => `${fetcher}:${release.guid}@${release.address ?? ''}`;

/** Request headers of a file the book fetcher sends the backend. */
export const BOOK_FETCHER_HEADERS = {
  SHA256: 'x-book-sha256',
  /** URI-encoded, with the extension the bytes arrive in. */
  FILE_NAME: 'x-book-file-name',
  /** The mirror the file came from. */
  ADDRESS: 'x-book-address',
  /** The release it is, as {@link bookReleaseKey} names it. */
  RELEASE: 'x-book-release',
} as const;
