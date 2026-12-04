import { BOOK_FETCHER_TYPES } from '@vault/common/constants';

import { opdsUrl } from './flibusta';
import {
  absolute,
  authorsOf,
  bookFileName,
  entriesOf,
  feedTitle,
  fetchText,
  linksOf,
  parallel,
  preferAuthor,
  tagText,
} from './markup';
import {
  isShelfFormat,
  type BookFetcherPlugin,
  type FetcherConfig,
  type FetcherHost,
  type Release,
  type ShelfFormat,
} from './types';

/**
 * A self-hosted inpx-web library over OPDS. Its catalog is navigational: the
 * search returns title groups, each group lists files, and only a file's own
 * page carries the acquisition link — so a search is three hops, bounded at
 * every level.
 *
 * Optional basic auth protects only `/opds`; downloads are left open.
 */

const MAX_TITLE_GROUPS = 6;
const MAX_RESULTS = 16;
const MAX_CONCURRENT = 4;

const ACQUISITION_REL = 'http://opds-spec.org/acquisition';

/** inpx-web serves each file twice: `application/<ext>` and `application/<ext>+zip`. */
const formatOfMime = (mime: string): ShelfFormat | null => {
  const match = /^application\/([a-z0-9]+)(\+zip)?$/.exec(
    mime.toLowerCase().split(';')[0].trim(),
  );

  return match && isShelfFormat(match[1]) ? match[1] : null;
};

/** "The Body (fb2)": the extension appended to an entry title. */
const TITLE_EXTENSION = /\s*\(([a-z0-9]{2,5})\)\s*$/i;
/** A series number ahead of the title. */
const SERIES_NUMBER = /^\d+\.\s+/;

const NAVIGATION_IDS = new Set([
  'next_page',
  'error',
  'select_genre',
  'search_author',
  'search_series',
  'search_title',
  'search_genre',
  'search_help',
]);

/** "Размер: 20.7 MB (21 727 103 Bytes)". */
const SIZE_IN_CONTENT = /Размер:[^(]*\(([\d\s ]+?)\s*Bytes\)/;

interface InpxBook {
  uid: string;
  title: string;
  bookTitle: string;
  author: string | null;
}

interface InpxDetail {
  url: string;
  format: ShelfFormat;
  sizeBytes: number | null;
  language: string | null;
  author: string | null;
}

export const inpxWeb: BookFetcherPlugin = {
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

  async search(query, config, host, signal) {
    const term = query.title.trim();

    if (!term) {
      return [];
    }

    const groups = readTitleGroups(
      await fetchText(
        host,
        opdsUrl(config, '/search', { type: 'title', term }),
        headersFor(config),
      ),
    ).slice(0, MAX_TITLE_GROUPS);

    if (groups.length === 0) {
      return [];
    }

    // Kept per group so the catalog's relevance order survives the fan-out.
    const byGroup: InpxBook[][] = new Array(groups.length).fill([]);

    await parallel(
      groups.map((href, at) => ({ href, at })),
      MAX_CONCURRENT,
      signal,
      async (group) => {
        const feed = await fetchText(
          host,
          absolute(group.href, config.baseUrl),
          headersFor(config),
        ).catch((): null => null);

        byGroup[group.at] = feed ? readBooks(feed) : [];
      },
    );

    // The same file is filed under every title group it matches.
    const books = new Map<string, InpxBook>();

    for (const group of byGroup) {
      for (const book of group) {
        if (!books.has(book.uid)) {
          books.set(book.uid, book);
        }
      }
    }

    const chosen = preferAuthor([...books.values()], query.author).slice(
      0,
      Math.min(query.limit, MAX_RESULTS),
    );
    const details = new Map<string, InpxDetail>();

    await parallel(chosen, MAX_CONCURRENT, signal, async (book) => {
      const detail = await readDetail(book.uid, config, host).catch(
        (): null => null,
      );

      if (detail) {
        details.set(book.uid, detail);
      }
    });

    return chosen.flatMap((book): Release[] => {
      const detail = details.get(book.uid);

      return detail
        ? [
            {
              guid: book.uid,
              title: book.title,
              bookTitle: book.bookTitle,
              author: detail.author ?? book.author,
              downloadUrl: detail.url,
              sizeBytes: detail.sizeBytes,
              format: detail.format,
              language: detail.language,
            },
          ]
        : [];
    });
  },

  async test(config, host) {
    if (config.credential && !config.credential.includes(':')) {
      return {
        success: false,
        error: 'учётные данные должны быть в виде "логин:пароль"',
      };
    }

    try {
      const feed = await fetchText(
        host,
        opdsUrl(config, '', {}),
        headersFor(config),
      );

      if (!/<feed\b/.test(feed)) {
        return { success: false, error: 'ответ не похож на каталог OPDS' };
      }

      return { success: true, name: feedTitle(feed) ?? undefined };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },

  async resolveFile(release, config, host) {
    const detail = release.downloadUrl
      ? { url: release.downloadUrl, format: release.format }
      : await readDetail(release.guid, config, host);

    if (!detail) {
      throw new Error(`no file offered for "${release.title}"`);
    }

    return {
      url: detail.url,
      fileName: `${bookFileName(release)}.${detail.format}${
        detail.url.endsWith('/zip') ? '.zip' : ''
      }`,
      format: detail.format,
    };
  },
};

const headersFor = (config: FetcherConfig): Record<string, string> => ({
  Accept: 'application/atom+xml',
  ...(config.credential
    ? {
        Authorization: `Basic ${Buffer.from(config.credential, 'utf8').toString('base64')}`,
      }
    : {}),
});

const readTitleGroups = (feed: string): string[] => {
  const groups: string[] = [];

  for (const entry of entriesOf(feed)) {
    const id = tagText(entry, 'id');

    if (!id || NAVIGATION_IDS.has(id)) {
      continue;
    }

    const href = linksOf(entry).find((link) =>
      link.href?.includes('/title?'),
    )?.href;

    if (href) {
      groups.push(href);
    }
  }

  return groups;
};

const readBooks = (feed: string): InpxBook[] => {
  const books: InpxBook[] = [];

  for (const entry of entriesOf(feed)) {
    const uid = tagText(entry, 'id');
    const title = tagText(entry, 'title');

    if (!uid || !title || NAVIGATION_IDS.has(uid)) {
      continue;
    }

    if (!linksOf(entry).some((link) => link.href?.includes('/book?'))) {
      continue;
    }

    books.push({
      uid,
      title,
      bookTitle:
        title.replace(TITLE_EXTENSION, '').replace(SERIES_NUMBER, '').trim() ||
        title,
      author: tagText(entry, 'content'),
    });
  }

  return books;
};

const readDetail = async (
  uid: string,
  config: FetcherConfig,
  host: FetcherHost,
): Promise<InpxDetail | null> => {
  const feed = await fetchText(
    host,
    opdsUrl(config, '/book', { uid }),
    headersFor(config),
  );
  const [entry] = entriesOf(feed);

  if (!entry) {
    return null;
  }

  const compressed = config.settings.downloadCompressed !== false;
  const files = linksOf(entry)
    .filter((link) => link.rel === ACQUISITION_REL && link.href)
    .map((link) => ({
      href: link.href,
      zip: link.href.endsWith('/zip'),
      format: formatOfMime(link.type ?? ''),
    }))
    .filter(
      (file): file is { href: string; zip: boolean; format: ShelfFormat } =>
        file.format !== null,
    );

  const file =
    files.find((candidate) => candidate.zip === compressed) ?? files[0];

  if (!file) {
    return null;
  }

  const size = SIZE_IN_CONTENT.exec(tagText(entry, 'content') ?? '')?.[1];
  const sizeBytes = size ? Number(size.replace(/[\s ]/g, '')) : NaN;

  return {
    url: absolute(file.href, config.baseUrl),
    format: file.format,
    sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
    language:
      tagText(entry, 'dc:language') ?? tagText(entry, 'dcterms:language'),
    author: authorsOf(entry),
  };
};
