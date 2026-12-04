import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';

import { zipSync } from 'fflate';

import type { BookFetcher } from '../../entities/shelf.entity';

import {
  createHost,
  downloadCapped,
  DownloadTooBigError,
} from './fetcher-host';
import {
  AllAddressesFailedError,
  ShelfFetchersService,
} from './shelf-fetchers.service';
import { asDocument } from './shelf-requests.service';

const zip = (files: Record<string, string>): Buffer =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, text]) => [name, Buffer.from(text)]),
      ),
    ),
  );

describe('asDocument', () => {
  it('keeps a plain book as it is named', () => {
    const contents = Buffer.from('<FictionBook/>');

    expect(asDocument('A - B.fb2', contents)).toEqual({
      name: 'A - B.fb2',
      contents,
    });
  });

  it('keeps a zipped fb2 zipped, renamed to .fb2.zip', () => {
    const contents = zip({ 'book.fb2': '<FictionBook/>' });

    expect(asDocument('A - B.fb2.zip', contents).name).toBe('A - B.fb2.zip');
    expect(asDocument('A - B.zip', contents).name).toBe('A - B.fb2.zip');
  });

  it('unpacks a zipped epub or txt', () => {
    const contents = zip({ 'inner/book.txt': 'hello' });
    const unpacked = asDocument('A - B.txt.zip', contents);

    expect(unpacked.name).toBe('A - B.txt');
    expect(unpacked.contents.toString()).toBe('hello');
  });

  it('refuses archives without exactly one book, and unknown files', () => {
    expect(() => asDocument('x.zip', zip({ 'a.pdf': 'x' }))).toThrow(
      'В архиве нет книги',
    );
    expect(() =>
      asDocument('x.zip', zip({ 'a.txt': 'x', 'b.txt': 'y' })),
    ).toThrow('несколько');
    expect(() => asDocument('x.pdf', Buffer.from('%PDF'))).toThrow();
    expect(() => asDocument('x.zip', Buffer.from('not a zip'))).toThrow();
  });

  it('takes a file sent unpacked where a zip was promised', () => {
    const fb2 = Buffer.from('<FictionBook/>');

    expect(asDocument('A - B.fb2.zip', fb2)).toEqual({
      name: 'A - B.fb2',
      contents: fb2,
    });
    expect(asDocument('A - B.txt.zip', Buffer.from('hi')).name).toBe(
      'A - B.txt',
    );
  });

  it('ignores macOS resource forks in an archive', () => {
    const contents = zip({
      'book.fb2': '<FictionBook/>',
      '__MACOSX/._book.fb2': 'fork',
    });

    expect(asDocument('x.zip', contents).name).toBe('x.fb2.zip');
  });
});

describe('downloadCapped', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url === '/declared') {
        response.writeHead(200, { 'content-length': '100' });
        response.end('x'.repeat(100));
        return;
      }

      if (request.url === '/chunked') {
        response.writeHead(200);
        response.write('x'.repeat(60));
        response.end('x'.repeat(60));
        return;
      }

      response.writeHead(200, { 'content-type': 'application/epub+zip' });
      response.end('book');
    });

    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const host = () => createHost({ proxyUrl: '', timeoutMs: 5_000 });

  it('reads a file under the cap', async () => {
    const result = await downloadCapped(host(), `${base}/ok`, {}, 50);

    expect(result.contents.toString()).toBe('book');
    expect(result.contentType).toBe('application/epub+zip');
  });

  it('refuses a declared or streamed length past the cap', async () => {
    await expect(
      downloadCapped(host(), `${base}/declared`, {}, 50),
    ).rejects.toBeInstanceOf(DownloadTooBigError);
    await expect(
      downloadCapped(host(), `${base}/chunked`, {}, 100),
    ).rejects.toBeInstanceOf(DownloadTooBigError);
  });

  it('refuses non-http urls', async () => {
    await expect(host().fetch('file:///etc/passwd')).rejects.toThrow('refuses');
  });
});

describe('ShelfFetchersService.acrossAddresses', () => {
  const update = jest.fn();
  const service = new ShelfFetchersService({ update } as never);
  const row = (): BookFetcher =>
    ({
      id: 1,
      type: 'flibusta',
      enabled: true,
      addresses: ['https://a', 'https://b', 'https://c'],
      lastWorkingAddress: 'https://b',
      proxyUrl: '',
      credential: null,
      settings: {},
    }) as unknown as BookFetcher;

  beforeEach(() => update.mockReset());

  it('starts with the last working address', async () => {
    const tried: string[] = [];
    const result = await service.acrossAddresses(
      row(),
      1_000,
      async (config) => {
        tried.push(config.baseUrl);
        return 'found';
      },
    );

    expect(tried).toEqual(['https://b']);
    expect(result).toEqual({ address: 'https://b', result: 'found' });
    expect(update).not.toHaveBeenCalled();
  });

  it('moves on when it fails and remembers the one that answered', async () => {
    const tried: string[] = [];
    const fetcher = row();
    const result = await service.acrossAddresses(
      fetcher,
      1_000,
      async (config) => {
        tried.push(config.baseUrl);

        if (config.baseUrl !== 'https://c') {
          throw new Error('down');
        }

        return 'found';
      },
    );

    expect(tried).toEqual(['https://b', 'https://a', 'https://c']);
    expect(result.address).toBe('https://c');
    expect(update).toHaveBeenCalledWith(1, { lastWorkingAddress: 'https://c' });
    expect(fetcher.lastWorkingAddress).toBe('https://c');
  });

  it('reports every failure when none answers', async () => {
    await expect(
      service.acrossAddresses(row(), 1_000, async () => {
        throw new Error('down');
      }),
    ).rejects.toBeInstanceOf(AllAddressesFailedError);
  });
});
