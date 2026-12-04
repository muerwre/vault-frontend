import { BOOK_FETCHER_TYPES } from '@vault/common/constants';

import {
  absolute,
  attributesOf,
  bookFileName,
  fetchText,
  htmlText,
  preferAuthor,
} from './markup';
import {
  isShelfFormat,
  type BookFetcherPlugin,
  type FetcherConfig,
  type FetcherHost,
  type Release,
} from './types';

/**
 * Library Genesis mirrors running the LibGen+ site (`index.php` search, results
 * in `#tablelibgen`). It has no OPDS, so results are read off the HTML table,
 * a row at a time. A row is recognised by its md5, its format by the cell
 * holding only an extension; downloads go through `ads.php?md5=`, whose page
 * links the file at `get.php?md5=…&key=…`.
 */

const MAX_RESULTS = 40;

const MD5 = /md5=([a-f0-9]{32})/i;

/** Extensions a cell may hold; only shelf formats survive. */
const EXTENSIONS = new Set([
  'epub',
  'fb2',
  'txt',
  'pdf',
  'djvu',
  'mobi',
  'azw3',
  'rtf',
  'doc',
  'docx',
  'zip',
  'rar',
  'chm',
  'lit',
]);

const SIZE = /^(\d+(?:[.,]\d+)?)\s*(bytes|b|kb|mb|gb)$/i;

const SIZE_SCALE: Record<string, number> = {
  bytes: 1,
  b: 1,
  kb: 1024,
  mb: 1024 ** 2,
  gb: 1024 ** 3,
};

/** Links naming the book itself rather than a series, a publisher or a mirror. */
const TITLE_HREF = /(edition\.php|book\/index\.php|\/fiction\/[a-f0-9]{32})/i;

/** Pages a download page links to the file from. */
const GET_HREF = /href\s*=\s*["']([^"']*get\.php\?[^"']*md5=[^"']+)["']/i;

interface LibgenRow {
  md5: string;
  title: string;
  author: string | null;
  format: string;
  sizeBytes: number | null;
  language: string | null;
  mirror: string;
}

export const libgen: BookFetcherPlugin = {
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

  async search(query, config, host) {
    const term = query.title.trim();

    if (!term) {
      return [];
    }

    const url = new URL('/index.php', config.baseUrl);

    url.searchParams.set('req', term);
    url.searchParams.append('columns[]', 't');
    url.searchParams.append('columns[]', 'a');
    url.searchParams.append('objects[]', 'f');
    url.searchParams.append('objects[]', 'e');

    for (const topic of topicsOf(config.settings.topics)) {
      url.searchParams.append('topics[]', topic);
    }

    url.searchParams.set('res', '100');
    url.searchParams.set('filesuns', 'all');

    const page = await fetchText(host, url.href, htmlHeaders(config));

    if (!/<table\b/i.test(page)) {
      throw host.fail('error', 'answered with a page holding no results table');
    }

    const rows = readRows(page, config.baseUrl).filter((row) =>
      isShelfFormat(row.format),
    );

    return preferAuthor(rows, query.author)
      .slice(0, Math.min(query.limit, MAX_RESULTS))
      .map(
        (row): Release => ({
          guid: row.md5,
          title: row.title,
          author: row.author,
          downloadUrl: row.mirror,
          sizeBytes: row.sizeBytes,
          format: row.format as Release['format'],
          language: row.language,
        }),
      );
  },

  async test(config, host) {
    try {
      const page = await fetchText(
        host,
        absolute('/index.php', config.baseUrl),
        htmlHeaders(config),
      );

      if (!/name\s*=\s*["']req["']/i.test(page)) {
        return { success: false, error: 'на странице нет поиска LibGen' };
      }

      return {
        success: true,
        name: /<title>([^<]*)<\/title>/i.exec(page)?.[1]?.trim(),
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  },

  async resolveFile(release, config, host) {
    const mirror =
      release.downloadUrl ??
      absolute(`/ads.php?md5=${release.guid}`, config.baseUrl);

    return {
      url: await resolveDownload(mirror, host, htmlHeaders(config)),
      fileName: `${bookFileName(release)}.${release.format}`,
      format: release.format,
      headers: htmlHeaders(config),
    };
  },
};

/** Headers for every page and the download itself. */
export const htmlHeaders = (config: FetcherConfig): Record<string, string> => {
  const agent =
    typeof config.settings.userAgent === 'string'
      ? config.settings.userAgent.trim()
      : '';

  return { Accept: 'text/html', ...(agent ? { 'User-Agent': agent } : {}) };
};

const topicsOf = (raw: unknown): string[] => {
  const topics = (typeof raw === 'string' ? raw : 'l,f')
    .split(',')
    .map((topic) => topic.trim())
    .filter((topic) => /^[a-z]$/.test(topic));

  return topics.length > 0 ? topics : ['l', 'f'];
};

/** A mirror page is either the file itself or a page linking `get.php`. */
const resolveDownload = async (
  mirror: string,
  host: FetcherHost,
  headers: Record<string, string>,
): Promise<string> => {
  if (/get\.php\?/i.test(mirror)) {
    return mirror;
  }

  const page = await fetchText(host, mirror, headers);
  const href = GET_HREF.exec(page)?.[1];

  if (!href) {
    throw host.fail('error', 'download page links no file');
  }

  return absolute(href.replace(/&amp;/g, '&'), mirror);
};

/** Rows of every table on the page that name a book by md5. */
export const readRows = (page: string, baseUrl: string): LibgenRow[] => {
  const rows: LibgenRow[] = [];
  const seen = new Set<string>();

  for (const [, row] of page.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const md5 = MD5.exec(row)?.[1]?.toLowerCase();

    if (!md5 || seen.has(md5)) {
      continue;
    }

    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (match) => match[1],
    );

    if (cells.length < 6) {
      continue;
    }

    const texts = cells.map(htmlText);
    const format = texts
      .map((text) => text.toLowerCase())
      .find((text) => EXTENSIONS.has(text));
    const title = titleOf(cells);

    if (!format || !title) {
      continue;
    }

    seen.add(md5);
    rows.push({
      md5,
      title,
      author: authorOf(texts[1]),
      format,
      sizeBytes: sizeOf(texts),
      language: languageOf(texts),
      mirror: mirrorOf(row, md5, baseUrl),
    });
  }

  return rows;
};

/** The text of the link naming the book, up to its first line break. */
const titleOf = (cells: string[]): string | null => {
  for (const cell of cells) {
    for (const [, attributes, inner] of cell.matchAll(
      // Attributes may hold markup: tooltips carry `<br>` inside `title`.
      /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a>/gi,
    )) {
      const href = attributesOf(attributes).href ?? '';

      if (!TITLE_HREF.test(href)) {
        continue;
      }

      const text = htmlText(inner.split(/<br\s*\/?>/i)[0]);

      if (text) {
        return text;
      }
    }
  }

  return null;
};

/** "Herbert, Brian(aut); Anderson, Kevin J.(aut) [1962-]" without roles and dates. */
const authorOf = (text: string | undefined): string | null =>
  (text ?? '')
    .replace(/\s*\([a-z]{2,4}\.?\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .split(';')
    .map((name) => name.trim())
    .filter(Boolean)
    .join('; ') || null;

const sizeOf = (texts: string[]): number | null => {
  for (const text of texts) {
    const match = SIZE.exec(text.replace(/ /g, ' '));

    if (match) {
      return Math.round(
        Number(match[1].replace(',', '.')) * SIZE_SCALE[match[2].toLowerCase()],
      );
    }
  }

  return null;
};

const LANGUAGES: Record<string, string> = {
  russian: 'ru',
  english: 'en',
  german: 'de',
  french: 'fr',
  spanish: 'es',
  ukrainian: 'uk',
};

const languageOf = (texts: string[]): string | null => {
  for (const text of texts) {
    const code = LANGUAGES[text.toLowerCase()];

    if (code) {
      return code;
    }
  }

  return null;
};

/** The mirror's own download page; another mirror's when it links none. */
const mirrorOf = (row: string, md5: string, baseUrl: string): string => {
  const own = /href\s*=\s*["']([^"']*ads\.php\?md5=[^"']+)["']/i.exec(row)?.[1];

  return absolute(
    (own ?? `/ads.php?md5=${md5}`).replace(/&amp;/g, '&'),
    baseUrl,
  );
};
