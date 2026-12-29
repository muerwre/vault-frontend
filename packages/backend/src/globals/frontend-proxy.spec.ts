import { createServer, type RequestListener, type Server } from 'http';
import type { AddressInfo } from 'net';

import { createFrontendProxy, getFrontendUrl } from './frontend-proxy';

describe('getFrontendUrl', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
    delete process.env.FRONTEND_URL;
  });

  afterAll(() => {
    process.env = env;
  });

  it('prefers the configured address', () => {
    process.env.NODE_ENV = 'development';
    process.env.FRONTEND_URL = 'http://frontend:3000';

    expect(getFrontendUrl()).toBe('http://frontend:3000');
  });

  it('defaults to the dev server in development only', () => {
    process.env.NODE_ENV = 'development';
    expect(getFrontendUrl()).toBe('http://localhost:3001');

    process.env.NODE_ENV = 'production';
    expect(getFrontendUrl()).toBe('');
  });
});

describe('createFrontendProxy', () => {
  const servers: Server[] = [];

  const listen = async (handler: RequestListener): Promise<string> => {
    const server = createServer(handler);
    servers.push(server);
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );

    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  let backend: string;

  beforeAll(async () => {
    const frontend = await listen((req, res) => res.end(`page ${req.url}`));
    const proxy = createFrontendProxy(frontend);

    backend = await listen(
      (req, res) => void proxy(req, res, () => res.end('api')),
    );
  });

  afterAll(async () => {
    for (const server of servers) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  const ask = async (path: string, method = 'GET') =>
    (await fetch(`${backend}${path}`, { method })).text();

  it('forwards pages to the frontend', async () => {
    expect(await ask('/')).toBe('page /');
    expect(await ask('/post1?a=b')).toBe('page /post1?a=b');
    // only the exact prefix belongs to the api
    expect(await ask('/apiary')).toBe('page /apiary');
  });

  it('keeps the api and every write to itself', async () => {
    expect(await ask('/api')).toBe('api');
    expect(await ask('/api/nodes/')).toBe('api');
    expect(await ask('/post1', 'POST')).toBe('api');
  });
});
