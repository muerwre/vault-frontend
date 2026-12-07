import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';

import { createHost, downloadCapped, DownloadTooBigError } from './host';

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

  afterAll(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );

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

  it('refuses an unusable proxy', () => {
    expect(() =>
      createHost({ proxyUrl: 'gopher://x', timeoutMs: 1_000 }),
    ).toThrow();
  });
});
