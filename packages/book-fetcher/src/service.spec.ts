import { createHash } from 'crypto';
import { mkdtempSync } from 'fs';
import { createServer, type IncomingMessage, type Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';

import { BOOK_FETCHER_HEADERS } from '@vault/common/constants';

import { BackendClient } from './backend';
import { Catalogs } from './catalogs';
import { DownloadQueue } from './downloads';
import { createBookFetcherServer } from './server';
import { FetcherStore } from './store';

const KEY = 'spec-key';

const listen = async (server: Server): Promise<string> => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const close = (server: Server) =>
  new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

const body = async (request: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

/** A one-book Flibusta whose download is as big as `size`. */
const catalog = (size = 16) =>
  createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://local');

    if (url.pathname === '/opds/search') {
      response.end(`<feed><title>Результат поиска</title>
<entry><title>Куджо</title><author><name>Кинг Стивен</name></author>
<content type="text/html">Размер: 1 Kb</content>
<link href="/b/1/fb2" rel="http://opds-spec.org/acquisition/open-access" type="application/fb2+zip"/>
</entry></feed>`);
      return;
    }

    if (url.pathname === '/b/1/fb2') {
      response.end('z'.repeat(size));
      return;
    }

    response.end(
      '<feed><title>Flibusta</title><link href="/opds/search?searchTerm={searchTerms}" rel="search"/></feed>',
    );
  });

interface Received {
  statuses: { id: number; body: unknown }[];
  files: { id: number; headers: IncomingMessage['headers']; body: Buffer }[];
}

/** Records what the fetcher reports, as the backend would receive it. */
const backend = (received: Received) =>
  createServer(async (request, response) => {
    expect(request.headers.authorization).toBe(`Bearer ${KEY}`);

    const match = /requests\/(\d+)\/(status|file)$/.exec(request.url ?? '');
    const id = Number(match?.[1]);
    const data = await body(request);

    if (match?.[2] === 'status') {
      received.statuses.push({ id, body: JSON.parse(data.toString()) });
    } else {
      received.files.push({ id, headers: request.headers, body: data });
    }

    response.writeHead(204);
    response.end();
  });

describe('book fetcher service', () => {
  let catalogServer: Server;
  let bigCatalog: Server;
  let backendServer: Server;
  let service: Server;
  let store: FetcherStore;
  let queue: DownloadQueue;
  let base: string;
  let catalogUrl: string;
  let bigUrl: string;
  const received: Received = { statuses: [], files: [] };

  const call = (
    path: string,
    payload?: unknown,
    { key = KEY, method }: { key?: string; method?: string } = {},
  ) =>
    fetch(`${base}${path}`, {
      method: method ?? (payload === undefined ? 'GET' : 'POST'),
      headers: { authorization: `Bearer ${key}` },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = async (response: Response): Promise<any> => response.json();

  /** Only Flibusta, at the given mirrors. */
  const useFlibusta = async (addresses: string[]) => {
    await store.update('inpx-web', { enabled: false });
    await store.update('flibusta', {
      enabled: true,
      addresses,
      settings: { formats: 'fb2' },
    });
  };

  beforeAll(async () => {
    catalogServer = catalog();
    bigCatalog = catalog(64);
    backendServer = backend(received);
    catalogUrl = await listen(catalogServer);
    bigUrl = await listen(bigCatalog);

    store = new FetcherStore(
      join(mkdtempSync(join(tmpdir(), 'book-fetcher-')), 'fetchers.json'),
    );
    await store.load();

    queue = new DownloadQueue(
      new BackendClient(await listen(backendServer), KEY),
      store,
      { concurrency: 1, timeoutMs: 2_000, maxBytes: 32, uploadRetryMs: [] },
    );
    service = createBookFetcherServer({
      key: KEY,
      store,
      catalogs: new Catalogs(store, 2_000),
      queue,
    });
    base = await listen(service);
  });

  afterAll(async () => {
    await Promise.all(
      [catalogServer, bigCatalog, backendServer, service].map(close),
    );
  });

  beforeEach(() => {
    received.statuses.length = 0;
    received.files.length = 0;
  });

  it('refuses calls without the key', async () => {
    expect((await call('/health', undefined, { key: 'wrong' })).status).toBe(
      401,
    );
    expect((await call('/health')).status).toBe(200);
  });

  it('lists and changes its catalogs', async () => {
    const list = await json(await call('/fetchers'));

    expect(list.fetchers).toHaveLength(3);

    const changed = await call(
      '/fetchers/flibusta',
      { addresses: ['https://x.example/'] },
      { method: 'PATCH' },
    );

    expect((await json(changed)).fetcher.addresses).toEqual([
      'https://x.example',
    ]);

    const refused = await call(
      '/fetchers/flibusta',
      { addresses: ['ftp://x'] },
      { method: 'PATCH' },
    );

    expect(refused.status).toBe(400);
    expect((await json(refused)).error).toContain('Неверный адрес');
  });

  it('searches every enabled catalog, remembering the mirror that answered', async () => {
    await useFlibusta(['http://127.0.0.1:1', catalogUrl]);

    const { results } = await json(
      await call('/search', { query: 'Куджо', limit: 10 }),
    );

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      fetcher: 'flibusta',
      label: 'Флибуста',
    });
    expect(results[0].releases[0]).toMatchObject({
      title: 'Куджо',
      author: 'Кинг Стивен',
      format: 'fb2',
      address: catalogUrl,
    });
    expect(store.get('flibusta')).toMatchObject({
      last_working_address: catalogUrl,
      available: true,
    });
    expect((await json(await call('/health'))).available).toBe(true);
  });

  it('answers a catalog that failed everywhere with its error', async () => {
    await useFlibusta(['http://127.0.0.1:1']);

    const { results } = await json(
      await call('/search', { query: 'Куджо', limit: 10 }),
    );

    expect(results[0]).toMatchObject({ fetcher: 'flibusta', releases: [] });
    expect(results[0].error).toContain('127.0.0.1:1');
    // One failed search does not take the catalog down; its checks do.
    expect(store.get('flibusta')?.available).not.toBe(false);
  });

  it('tests every mirror and records availability', async () => {
    await useFlibusta(['http://127.0.0.1:1', catalogUrl]);

    const result = await json(await call('/fetchers/flibusta/test', {}));

    expect(
      result.results.map((it: { success: boolean }) => it.success),
    ).toEqual([false, true]);
    expect(store.get('flibusta')?.available).toBe(true);
  });

  it('downloads and hands the file over with its checksum', async () => {
    await useFlibusta([catalogUrl]);

    const response = await call('/downloads', {
      request_id: 7,
      fetcher: 'flibusta',
      release: {
        address: catalogUrl,
        guid: '1',
        title: 'Куджо',
        author: 'Кинг Стивен',
        downloadUrl: `${catalogUrl}/b/1/fb2`,
        sizeBytes: null,
        format: 'fb2',
      },
    });

    expect(response.status).toBe(202);
    await queue.idle();

    expect(received.statuses).toEqual([
      {
        id: 7,
        body: { status: 'downloading', release: `flibusta:1@${catalogUrl}` },
      },
    ]);
    expect(received.files).toHaveLength(1);

    const [file] = received.files;

    expect(file.id).toBe(7);
    expect(file.body.toString()).toBe('z'.repeat(16));
    expect(file.headers[BOOK_FETCHER_HEADERS.SHA256]).toBe(
      createHash('sha256').update(file.body).digest('hex'),
    );
    expect(
      decodeURIComponent(String(file.headers[BOOK_FETCHER_HEADERS.FILE_NAME])),
    ).toBe('Кинг Стивен - Куджо.fb2.zip');
    expect(file.headers[BOOK_FETCHER_HEADERS.ADDRESS]).toBe(catalogUrl);
    expect(
      decodeURIComponent(String(file.headers[BOOK_FETCHER_HEADERS.RELEASE])),
    ).toBe(`flibusta:1@${catalogUrl}`);
  });

  it('reports a mirror that cannot be reached as worth retrying', async () => {
    await useFlibusta(['http://127.0.0.1:1']);
    await call('/downloads', {
      request_id: 8,
      fetcher: 'flibusta',
      release: {
        address: 'http://127.0.0.1:1',
        guid: '1',
        title: 'Куджо',
        downloadUrl: 'http://127.0.0.1:1/b/1/fb2',
        sizeBytes: null,
        format: 'fb2',
      },
    });
    await queue.idle();

    expect(received.statuses[1]).toMatchObject({
      id: 8,
      body: { status: 'failed', retryable: true },
    });
    expect((received.statuses[1].body as { error: string }).error).toContain(
      'Источник недоступен',
    );
  });

  it('reports a file over the cap as final', async () => {
    await useFlibusta([bigUrl]);
    await call('/downloads', {
      request_id: 9,
      fetcher: 'flibusta',
      release: {
        address: bigUrl,
        guid: '1',
        title: 'Куджо',
        downloadUrl: `${bigUrl}/b/1/fb2`,
        sizeBytes: null,
        format: 'fb2',
      },
    });
    await queue.idle();

    expect(received.statuses[1]).toEqual({
      id: 9,
      body: {
        status: 'failed',
        release: `flibusta:1@${bigUrl}`,
        error: 'Файл больше 0 МБ',
        retryable: false,
      },
    });
    expect(received.files).toHaveLength(0);
  });

  it('takes a request once while it is under way', async () => {
    await useFlibusta(['http://127.0.0.1:1']);

    const request = {
      request_id: 10,
      fetcher: 'flibusta' as const,
      release: {
        address: 'http://127.0.0.1:1',
        guid: '1',
        title: 'x',
        downloadUrl: null as string | null,
        sizeBytes: null as number | null,
        format: 'fb2',
      },
    };

    expect(queue.enqueue(request)).toBe(true);
    // Under way at once, with nothing ahead of it: a second one is refused.
    expect(queue.enqueue(request)).toBe(false);
    await queue.idle();
  });

  it('refuses a download from a disabled catalog for good', async () => {
    await store.update('flibusta', { enabled: false });
    await call('/downloads', {
      request_id: 11,
      fetcher: 'flibusta',
      release: {
        address: catalogUrl,
        guid: '1',
        title: 'Куджо',
        downloadUrl: `${catalogUrl}/b/1/fb2`,
        sizeBytes: null,
        format: 'fb2',
      },
    });
    await queue.idle();

    const release = `flibusta:1@${catalogUrl}`;

    expect(received.statuses).toEqual([
      { id: 11, body: { status: 'downloading', release } },
      {
        id: 11,
        body: {
          status: 'failed',
          release,
          error: 'Источник отключён, выберите другой',
          retryable: false,
        },
      },
    ]);
  });
});
