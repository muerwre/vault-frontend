import { BOOK_FETCHER_TYPES } from '@vault/common/constants';

import {
  absolute,
  authorsOf,
  bookFileName,
  entriesOf,
  feedTitle,
  fetchText,
  linksOf,
  preferAuthor,
  tagText,
} from './markup';
import {
  isShelfFormat,
  SHELF_FORMATS,
  type BookFetcherPlugin,
  type FetcherConfig,
  type Release,
  type ShelfFormat,
} from './types';

/**
 * Flibusta's public OPDS catalog. Its book search is flat: one request to
 * `/opds/search?searchType=books&searchTerm=` returns whole books with every
 * acquisition link inline. Without `searchType=books` it answers with a
 * navigation feed holding no books at all.
 */

/** A page holds 20 books; the catalog is slow, so two pages at most. */
const MAX_RESULTS = 40;
const MAX_PAGES = 2;

const ACQUISITION_PREFIX = 'http://opds-spec.org/acquisition';

/** A download link names the book and its format: `/b/26763/fb2`, on some mirrors `/b/26763/fb2/opds`. */
const DOWNLOAD_HREF = /\/b\/(\d+)(?:\/([a-z0-9+.-]+))?(?:\/opds)?\/?$/i;

/** Whether the bytes of a format arrive zipped decides the saved name. */
const FILE_BY_MIME: Record<string, { format: ShelfFormat; zipped: boolean }> = {
  'application/fb2+zip': { format: 'fb2', zipped: true },
  'application/txt+zip': { format: 'txt', zipped: true },
  'application/epub+zip': { format: 'epub', zipped: false },
};

const ZIPPED_BY_FORMAT: Record<ShelfFormat, boolean> = {
  fb2: true,
  txt: true,
  epub: false,
};

/** "Размер: 237 Kb" in the escaped HTML `content`; the unpacked size, in KiB. */
const SIZE_IN_CONTENT = /Размер:\s*([\d\s\u00a0,.]+?)\s*(Kb|Mb|b)\b/i;

/** "Кадж [=Куджо]": the same work under a second title. */
const ALTERNATE_TITLE = /\s*\[=([^\]]+)\]/g;

/** Edition notes bracketed onto a title: "[сборник]", "[СИ]". */
const TITLE_ANNOTATION = /\s*\[[^\]]*\]/g;

const DEFAULT_FORMATS = 'fb2,epub';

interface FlibustaFile {
  id: string;
  format: ShelfFormat;
  zipped: boolean;
  url: string;
}

interface FlibustaBook {
  id: string;
  title: string;
  bookTitle: string;
  files: FlibustaFile[];
  sizeBytes: number | null;
  language: string | null;
  author: string | null;
}

export const flibusta: BookFetcherPlugin = {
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
      default: DEFAULT_FORMATS,
    },
  ],

  async search(query, config, host, signal) {
    // The bare title: Flibusta matches the whole term against titles.
    const term = query.title.trim();
    const wanted = Math.min(query.limit, MAX_RESULTS);

    if (!term || wanted <= 0) {
      return [];
    }

    const books: FlibustaBook[] = [];
    let next: string | null = opdsUrl(config, '/search', {
      searchType: 'books',
      searchTerm: term,
    });

    for (
      let page = 0;
      page < MAX_PAGES && next && books.length < wanted;
      page += 1
    ) {
      if (signal?.aborted) {
        break;
      }

      const feed = await fetchText(host, absolute(next, config.baseUrl), ATOM);
      const found = readBooks(feed, term, config.baseUrl);

      books.push(...found);
      next = found.length > 0 ? nextPage(feed, config) : null;
    }

    const formats = formatsFrom(config);
    const releases: Release[] = [];

    for (const book of preferAuthor(books, query.author)) {
      if (releases.length >= wanted) {
        break;
      }

      const file = pickFile(book.files, formats);

      if (!file) {
        continue;
      }

      releases.push({
        guid: book.id,
        title: book.title,
        bookTitle: book.bookTitle,
        author: book.author,
        downloadUrl: file.url,
        sizeBytes: book.sizeBytes,
        format: file.format,
        language: book.language,
      });
    }

    return releases;
  },

  async test(config, host) {
    try {
      const feed = await fetchText(host, opdsUrl(config, '', {}), ATOM);

      if (!/<feed\b/.test(feed)) {
        return { success: false, error: 'ответ не похож на каталог OPDS' };
      }

      // Every OPDS root is a feed; only Flibusta searches by `searchTerm=`.
      if (!/[?&]searchTerm=/.test(feed)) {
        return {
          success: false,
          error: 'это OPDS, но не Флибуста: поиск не по searchTerm',
        };
      }

      return { success: true, name: feedTitle(feed) ?? undefined };
    } catch (error) {
      return { success: false, error: errorText(error) };
    }
  },

  async resolveFile(release, config) {
    const url =
      release.downloadUrl ??
      (/^\d+$/.test(release.guid)
        ? absolute(`/b/${release.guid}/${release.format}`, config.baseUrl)
        : null);

    if (!url) {
      throw new Error(`no file offered for "${release.title}"`);
    }

    return {
      url,
      fileName: `${bookFileName(release)}.${release.format}${
        ZIPPED_BY_FORMAT[release.format] ? '.zip' : ''
      }`,
      format: release.format,
    };
  },
};

const ATOM = { Accept: 'application/atom+xml' };

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const readBooks = (
  feed: string,
  term: string,
  baseUrl: string,
): FlibustaBook[] => {
  const books: FlibustaBook[] = [];

  for (const entry of entriesOf(feed)) {
    const title = tagText(entry, 'title');

    if (!title) {
      continue;
    }

    // Navigation entries are the ones with no download link.
    const files = readFiles(entry, baseUrl);

    if (files.length === 0) {
      continue;
    }

    books.push({
      id: files[0].id,
      title,
      bookTitle: bestTitle(titlesOf(title), term),
      files,
      sizeBytes: sizeOf(tagText(entry, 'content') ?? ''),
      language:
        tagText(entry, 'dc:language') ?? tagText(entry, 'dcterms:language'),
      author: authorsOf(entry),
    });
  }

  return books;
};

const readFiles = (entry: string, baseUrl: string): FlibustaFile[] => {
  const files: FlibustaFile[] = [];

  for (const link of linksOf(entry)) {
    if (!link.href || !(link.rel ?? '').startsWith(ACQUISITION_PREFIX)) {
      continue;
    }

    const parts = DOWNLOAD_HREF.exec(link.href);

    if (!parts) {
      continue;
    }

    const byMime =
      FILE_BY_MIME[(link.type ?? '').toLowerCase().split(';')[0].trim()];
    const format = byMime?.format ?? parts[2]?.toLowerCase();

    if (!isShelfFormat(format)) {
      continue;
    }

    files.push({
      id: parts[1],
      format,
      zipped: byMime?.zipped ?? ZIPPED_BY_FORMAT[format],
      url: absolute(link.href, baseUrl),
    });
  }

  return files;
};

const pickFile = (
  files: FlibustaFile[],
  wanted: ShelfFormat[],
): FlibustaFile | null => {
  for (const format of wanted) {
    const found = files.find((file) => file.format === format);

    if (found) {
      return found;
    }
  }

  return null;
};

export const formatsFrom = (config: FetcherConfig): ShelfFormat[] => {
  const raw =
    typeof config.settings.formats === 'string'
      ? config.settings.formats
      : DEFAULT_FORMATS;
  const wanted = raw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(isShelfFormat);

  return wanted.length > 0 ? wanted : ['fb2'];
};

const titlesOf = (raw: string): string[] => {
  const alternates = [...raw.matchAll(ALTERNATE_TITLE)].map((match) =>
    match[1].trim(),
  );
  const primary = raw
    .replace(ALTERNATE_TITLE, ' ')
    .replace(TITLE_ANNOTATION, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return [primary, ...alternates].filter(Boolean);
};

const bestTitle = (titles: string[], term: string): string => {
  const wanted = term.trim().toLowerCase();

  return (
    titles.find((title) => title.toLowerCase() === wanted) ??
    titles.find((title) => title.toLowerCase().includes(wanted)) ??
    titles[0]
  );
};

const sizeOf = (content: string): number | null => {
  const found = SIZE_IN_CONTENT.exec(content);

  if (!found) {
    return null;
  }

  const amount = Number(found[1].replace(/[\s\u00a0]/g, '').replace(',', '.'));

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const unit = found[2].toLowerCase();
  const scale = unit === 'mb' ? 1024 * 1024 : unit === 'kb' ? 1024 : 1;

  return Math.round(amount * scale);
};

const nextPage = (feed: string, config: FetcherConfig): string | null => {
  const head = feed.split(/<entry\b/)[0];
  const href = linksOf(head).find((link) => link.rel === 'next')?.href;

  return href ? absolute(href, config.baseUrl) : null;
};

export const opdsUrl = (
  config: FetcherConfig,
  path: string,
  params: Record<string, string>,
): string => {
  const configured =
    typeof config.settings.opdsRoot === 'string'
      ? config.settings.opdsRoot.trim()
      : '';
  const root = (configured || '/opds').replace(/\/+$/, '');
  const url = new URL(`${root}${path}`, config.baseUrl);

  url.search = new URLSearchParams(params).toString();

  return url.href;
};
