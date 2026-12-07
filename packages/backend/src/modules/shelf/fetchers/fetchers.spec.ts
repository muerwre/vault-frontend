import { readFileSync } from 'fs';
import { join } from 'path';

import { flibusta } from './flibusta';
import { inpxWeb } from './inpx-web';
import { libgen } from './libgen';
import {
  FetcherFailure,
  type FetcherConfig,
  type FetcherHost,
  type Release,
} from './types';

const fixture = (name: string): string =>
  readFileSync(join(__dirname, 'fixtures', name), 'utf8');

interface Call {
  url: string;
  headers: Record<string, string>;
}

const makeHost = (
  respond: (url: string) => Response | Promise<Response>,
): FetcherHost & { calls: Call[] } => {
  const calls: Call[] = [];

  return {
    calls,
    fail: (kind, message) => new FetcherFailure(kind, message),
    fetch: async (url, init) => {
      calls.push({ url, headers: init?.headers ?? {} });
      return respond(url);
    },
  };
};

const ok = (body: string): Response => new Response(body, { status: 200 });

const config = (
  baseUrl: string,
  settings: Record<string, string | boolean> = {},
): FetcherConfig => ({ baseUrl, credential: null, settings });

describe('flibusta', () => {
  const BASE = 'https://flibusta.site';

  it('reads whole books from one search request', async () => {
    const host = makeHost(() => ok(fixture('search-books.opds')));
    const [first, ...rest] = await flibusta.search(
      { title: 'Куджо', limit: 30 },
      config(BASE),
      host,
    );

    expect(host.calls).toHaveLength(1);

    const url = new URL(host.calls[0].url);

    expect(url.pathname).toBe('/opds/search');
    expect(url.searchParams.get('searchType')).toBe('books');
    expect(url.searchParams.get('searchTerm')).toBe('Куджо');
    expect(first).toMatchObject({
      guid: '26763',
      title: 'Кадж [=Куджо]',
      bookTitle: 'Куджо',
      author: 'Кинг Стивен',
      format: 'fb2',
      language: 'ru',
      sizeBytes: 237 * 1024,
      downloadUrl: `${BASE}/b/26763/fb2`,
    });
    expect(rest.length).toBeGreaterThan(0);
  });

  it('reads links a mirror suffixes with /opds', async () => {
    const host = makeHost(() => ok(fixture('search-books-opds-suffix.opds')));
    const [first] = await flibusta.search(
      { title: 'Куджо', limit: 30 },
      config('https://flibusta.is'),
      host,
    );

    expect(first).toMatchObject({
      guid: '26763',
      format: 'fb2',
      downloadUrl: 'https://flibusta.is/b/26763/fb2/opds',
    });
  });

  it('offers only the formats asked for', async () => {
    const host = makeHost(() => ok(fixture('search-books.opds')));
    const releases = await flibusta.search(
      { title: 'Куджо', limit: 30 },
      config(BASE, { formats: 'epub' }),
      host,
    );

    expect(releases.length).toBeGreaterThan(0);
    expect(releases.every((it) => it.format === 'epub')).toBe(true);
  });

  it('follows the next page while more books are wanted', async () => {
    const host = makeHost((url) =>
      ok(
        new URL(url).searchParams.has('pageNumber') || url.includes('/1')
          ? fixture('search-empty.opds')
          : fixture('search-books-paged.opds'),
      ),
    );

    const releases = await flibusta.search(
      { title: 'Колобок', limit: 40 },
      config(BASE),
      host,
    );

    expect(host.calls.length).toBe(2);
    // The pdf-only scan offers no shelf format.
    expect(releases.every((it) => it.format !== ('pdf' as never))).toBe(true);
  });

  it('finds nothing in a navigation feed', async () => {
    const host = makeHost(() => ok(fixture('search-nav.opds')));

    await expect(
      flibusta.search({ title: 'Куджо', limit: 30 }, config(BASE), host),
    ).resolves.toEqual([]);
  });

  it('reports a mirror answering 502 as unreachable', async () => {
    const host = makeHost(() => new Response('', { status: 502 }));

    await expect(
      flibusta.search({ title: 'Куджо', limit: 30 }, config(BASE), host),
    ).rejects.toMatchObject({ kind: 'unreachable' });
  });

  it('accepts a Flibusta root and refuses another catalog', async () => {
    await expect(
      flibusta.test(
        config(BASE),
        makeHost(() => ok(fixture('root.opds'))),
      ),
    ).resolves.toMatchObject({ success: true });
    await expect(
      flibusta.test(
        config(BASE),
        makeHost(() => ok(fixture('inpx-root.opds'))),
      ),
    ).resolves.toMatchObject({ success: false });
  });

  it('names a zipped fb2 download .fb2.zip and rebuilds a lost link', async () => {
    const release: Release = {
      guid: '26763',
      title: 'Кадж',
      author: 'Кинг Стивен',
      downloadUrl: null,
      sizeBytes: null,
      format: 'fb2',
    };
    const resolved = await flibusta.resolveFile(
      release,
      config('https://flibusta.is'),
      makeHost(() => ok('')),
    );

    expect(resolved.url).toBe('https://flibusta.is/b/26763/fb2');
    expect(resolved.fileName).toBe('Кинг Стивен - Кадж.fb2.zip');
  });
});

describe('inpx-web', () => {
  const BASE = 'https://books.example.org';
  const catalog = (book = fixture('inpx-book.opds')) =>
    makeHost((url) => {
      const path = new URL(url).pathname;

      if (path.endsWith('/search')) return ok(fixture('inpx-search.opds'));
      if (path.endsWith('/title')) return ok(fixture('inpx-title.opds'));
      if (path.endsWith('/book')) return ok(book);
      return ok(fixture('inpx-root.opds'));
    });

  it('walks title groups to the book page', async () => {
    const host = catalog();
    const releases = await inpxWeb.search(
      { title: 'The Body', limit: 30 },
      config(BASE),
      host,
    );

    expect(releases).toHaveLength(1);
    expect(releases[0]).toMatchObject({
      guid: 'ZXhhbXBsZS11aWQtZm9yLXRoZS1ib2R5LWZpeHR1cmU=',
      title: 'The Body (fb2)',
      bookTitle: 'The Body',
      format: 'fb2',
      sizeBytes: 483813,
      language: 'en',
      author: 'Кинг Стивен',
    });
    expect(releases[0].downloadUrl).toMatch(
      /^https:\/\/books\.example\.org\/book\/.+\/zip$/,
    );
    expect(
      host.calls.filter((it) => it.url.includes('/title?')).length,
    ).toBeLessThanOrEqual(6);
  });

  it('takes the plain copy when compression is off', async () => {
    const [release] = await inpxWeb.search(
      { title: 'The Body', limit: 30 },
      config(BASE, { downloadCompressed: false }),
      catalog(),
    );

    expect(release.downloadUrl?.endsWith('/zip')).toBe(false);
  });

  it('drops a book with no acquisition link', async () => {
    await expect(
      inpxWeb.search(
        { title: 'The Body', limit: 30 },
        config(BASE),
        catalog(fixture('inpx-book-missing.opds')),
      ),
    ).resolves.toEqual([]);
  });

  it('sends basic auth to the catalog', async () => {
    const host = catalog();

    await inpxWeb.search(
      { title: 'The Body', limit: 30 },
      { ...config(BASE), credential: 'reader:secret' },
      host,
    );

    expect(host.calls[0].headers.Authorization).toBe(
      `Basic ${Buffer.from('reader:secret').toString('base64')}`,
    );
  });

  it('names a zipped download with .zip', async () => {
    const resolved = await inpxWeb.resolveFile(
      {
        guid: 'x',
        title: 'The Body (fb2)',
        bookTitle: 'The Body',
        author: 'Кинг Стивен',
        downloadUrl: `${BASE}/book/abc/zip`,
        sizeBytes: null,
        format: 'fb2',
      },
      config(BASE),
      catalog(),
    );

    expect(resolved.fileName).toBe('Кинг Стивен - The Body.fb2.zip');
  });
});

describe('libgen', () => {
  const BASE = 'https://libgen.li';

  it('reads books off the results table', async () => {
    const host = makeHost(() => ok(fixture('libgen-search.html')));
    const releases = await libgen.search(
      { title: 'Dune Herbert', limit: 30 },
      config(BASE),
      host,
    );

    const url = new URL(host.calls[0].url);

    expect(url.pathname).toBe('/index.php');
    expect(url.searchParams.get('req')).toBe('Dune Herbert');
    expect(url.searchParams.getAll('topics[]')).toEqual(['l', 'f']);
    expect(releases).toHaveLength(6);
    expect(releases[0]).toEqual({
      guid: 'f7841e44df83a55b916ef711ceea6061',
      title: 'Tales of Dune',
      author: 'Herbert, Brian; Anderson, Kevin J.',
      downloadUrl: `${BASE}/ads.php?md5=f7841e44df83a55b916ef711ceea6061`,
      sizeBytes: 383 * 1024,
      format: 'epub',
      language: 'en',
    });
    expect(releases.every((it) => it.title && !/\bkB\b/.test(it.title))).toBe(
      true,
    );
  });

  it('offers only shelf formats', async () => {
    const page = fixture('libgen-search.html').replace(
      '<td>epub</td>',
      '<td>pdf</td>',
    );
    const releases = await libgen.search(
      { title: 'Dune Herbert', limit: 30 },
      config(BASE),
      makeHost(() => ok(page)),
    );

    expect(releases).toHaveLength(5);
    expect(releases.map((it) => it.guid)).not.toContain(
      'f7841e44df83a55b916ef711ceea6061',
    );
  });

  it('sends the configured user agent', async () => {
    const host = makeHost(() => ok(fixture('libgen-search.html')));

    await libgen.search(
      { title: 'Дюна', limit: 30 },
      config(BASE, { userAgent: 'Custom/1.0' }),
      host,
    );

    expect(host.calls[0].headers['User-Agent']).toBe('Custom/1.0');
  });

  it('refuses a page with no results table', async () => {
    const host = makeHost(() => ok('<html><body>parked</body></html>'));

    await expect(
      libgen.search({ title: 'Дюна', limit: 30 }, config(BASE), host),
    ).rejects.toBeInstanceOf(FetcherFailure);
  });

  it('resolves the download through the mirror page', async () => {
    const host = makeHost(() => ok(fixture('libgen-ads.html')));
    const resolved = await libgen.resolveFile(
      {
        guid: '0123456789abcdef0123456789abcdef',
        title: 'Дюна',
        author: 'Герберт Фрэнк',
        downloadUrl: null,
        sizeBytes: null,
        format: 'fb2',
      },
      config('https://libgen.bz'),
      host,
    );

    expect(host.calls[0].url).toBe(
      'https://libgen.bz/ads.php?md5=0123456789abcdef0123456789abcdef',
    );
    expect(resolved.url).toBe(
      'https://libgen.bz/get.php?md5=0123456789abcdef0123456789abcdef&key=ABC123',
    );
    expect(resolved.fileName).toBe('Герберт Фрэнк - Дюна.fb2');
  });

  it('accepts a page with the search form', async () => {
    await expect(
      libgen.test(
        config(BASE),
        makeHost(() => ok(fixture('libgen-search.html'))),
      ),
    ).resolves.toMatchObject({ success: true, name: 'Library Genesis' });
  });
});
