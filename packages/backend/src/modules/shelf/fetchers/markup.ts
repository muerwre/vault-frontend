import type { FetcherHost } from './types';

/**
 * Just enough Atom and HTML to read machine-generated catalog pages. Not a
 * general parser; the markup it reads is regular.
 */

export const USER_AGENT = 'Vault';

export const entriesOf = (xml: string): string[] =>
  [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/g)].map(
    (match) => match[1],
  );

export const tagText = (entry: string, name: string): string | null => {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(
    entry,
  );

  return match ? decodeXml(match[1]).trim() || null : null;
};

/** Every author `<name>`, joined; null when the entry names none. */
export const authorsOf = (entry: string): string | null => {
  const names: string[] = [];

  for (const block of entry.matchAll(/<author\b[^>]*>([\s\S]*?)<\/author>/g)) {
    for (const name of block[1].matchAll(/<name\b[^>]*>([\s\S]*?)<\/name>/g)) {
      const found = decodeXml(name[1]).trim();

      if (found && !names.includes(found)) {
        names.push(found);
      }
    }
  }

  return names.join(', ') || null;
};

export const linksOf = (entry: string): Record<string, string>[] =>
  [...entry.matchAll(/<link\b([^>]*?)\/?>/g)].map((match) =>
    attributesOf(match[1]),
  );

export const attributesOf = (raw: string): Record<string, string> => {
  const attributes: Record<string, string> = {};

  for (const attribute of raw.matchAll(
    /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
  )) {
    attributes[attribute[1].toLowerCase()] = decodeXml(
      attribute[2] ?? attribute[3] ?? '',
    );
  }

  return attributes;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi;

/** One pass: `&amp;lt;` must come out as the literal `&lt;`. */
export const decodeXml = (value: string): string =>
  value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(ENTITY, (whole, decimal, hex, name) => {
      if (name) {
        return NAMED_ENTITIES[String(name).toLowerCase()];
      }

      try {
        return String.fromCodePoint(
          Number.parseInt(decimal ?? hex, decimal ? 10 : 16),
        );
      } catch {
        return whole;
      }
    });

/** Visible text of an HTML fragment, whitespace collapsed. */
export const htmlText = (html: string): string =>
  decodeXml(html.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

export const absolute = (href: string, baseUrl: string): string =>
  new URL(href, baseUrl).href;

/** The feed's own title, read ahead of any entry. */
export const feedTitle = (feed: string): string | null =>
  tagText(feed.split(/<entry\b/)[0], 'title');

/**
 * Where an author was asked for, the books whose byline mentions them; all of
 * them when none do, since bylines are often transliterated differently.
 */
export const preferAuthor = <T extends { author?: string | null }>(
  books: T[],
  author: string | undefined,
): T[] => {
  if (!author) {
    return books;
  }

  const parts = author
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((part) => part.length >= 3);

  if (parts.length === 0) {
    return books;
  }

  const matched = books.filter((book) => {
    const byline = (book.author ?? '').toLowerCase();
    return parts.some((part) => byline.includes(part));
  });

  return matched.length > 0 ? matched : books;
};

/** A file name made of the author and title, safe for a filesystem. */
export const bookFileName = (release: {
  author?: string | null;
  bookTitle?: string;
  title: string;
}): string =>
  [release.author, release.bookTitle ?? release.title]
    .filter(Boolean)
    .join(' - ')
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'book';

/** Reads a page, turning transport and status failures into typed ones. */
export const fetchText = async (
  host: FetcherHost,
  url: string,
  headers: Record<string, string>,
): Promise<string> => {
  let response: Response;

  try {
    response = await host.fetch(url, {
      headers: { 'User-Agent': USER_AGENT, ...headers },
    });
  } catch (error) {
    throw asFailure(host, error);
  }

  if (!response.ok) {
    // Read to the end, or the connection waits for the collector.
    await response.body?.cancel().catch((): void => undefined);
  }

  if (response.status === 401 || response.status === 403) {
    throw host.fail('unauthorized', 'refused the request');
  }

  if (response.status === 429) {
    throw host.fail('throttled', 'is rate limiting us');
  }

  if (response.status >= 500) {
    throw host.fail('unreachable', `answered ${response.status}`);
  }

  if (!response.ok) {
    throw host.fail('error', `answered ${response.status}`);
  }

  return response.text();
};

export const asFailure = (host: FetcherHost, error: unknown): Error => {
  if (error instanceof Error && error.name === 'FetcherFailure') {
    return error;
  }

  const name = error instanceof Error ? error.name : '';

  if (name === 'AbortError' || name === 'TimeoutError') {
    return host.fail('timeout', 'did not answer in time');
  }

  // undici reports the socket error only as the cause.
  const reason = (error as { cause?: unknown } | null)?.cause;
  const cause = reason instanceof Error ? `: ${reason.message}` : '';

  return host.fail(
    'unreachable',
    `could not be reached (${error instanceof Error ? error.message : String(error)}${cause})`,
  );
};

/** Runs `work` over `items`, at most `limit` at a time. */
export const parallel = async <T>(
  items: T[],
  limit: number,
  signal: AbortSignal | undefined,
  work: (item: T) => Promise<void>,
): Promise<void> => {
  const queue = [...items];
  const worker = async (): Promise<void> => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      if (signal?.aborted) {
        return;
      }

      await work(next);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
};
