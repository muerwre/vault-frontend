import { createServer, request as httpRequest, type Server } from 'http';
import { connect, type AddressInfo } from 'net';

import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import type { DataSource } from 'typeorm';

import { authHeader, createTestApp, getDataSource } from './helpers/app';

/** A Flibusta with one book; `/b/2/fb2` is past the download cap. */
const catalog = (): Server =>
  createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');

    if (url.pathname === '/opds/search') {
      res.end(`<feed><title>Результат поиска</title>
<entry><title>Куджо</title><author><name>Кинг Стивен</name></author>
<dc:language>ru</dc:language><content type="text/html">Размер: 1 Kb</content>
<link href="/b/1/fb2" rel="http://opds-spec.org/acquisition/open-access" type="application/fb2+zip"/>
</entry>
<entry><title>Огромная</title><author><name>Автор</name></author>
<link href="/b/2/fb2" rel="http://opds-spec.org/acquisition/open-access" type="application/fb2+zip"/>
</entry></feed>`);
      return;
    }

    if (url.pathname === '/b/1/fb2') {
      res.writeHead(200, { 'content-type': 'application/zip' });
      res.end(Buffer.from('PK book bytes'));
      return;
    }

    if (url.pathname === '/b/2/fb2') {
      res.writeHead(200, { 'content-length': String(21 * 1024 * 1024) });
      res.end(Buffer.alloc(21 * 1024 * 1024));
      return;
    }

    res.end(
      '<feed><title>Flibusta</title><link href="/opds/search?searchTerm={searchTerms}" rel="search"/></feed>',
    );
  });

/**
 * An HTTP proxy, counting what passes through it: plain requests are
 * forwarded, secure ones tunnelled with CONNECT.
 */
const tunnel = (opened: string[]): Server => {
  const proxy = createServer((req, res) => {
    opened.push(String(req.url));

    const forwarded = httpRequest(
      String(req.url),
      { method: req.method, headers: req.headers },
      (upstream) => {
        res.writeHead(upstream.statusCode ?? 502, upstream.headers);
        upstream.pipe(res);
      },
    );

    forwarded.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(forwarded);
  });

  proxy.on('connect', (req, client, head) => {
    const [host, port] = String(req.url).split(':');
    const upstream = connect(Number(port), host, () => {
      opened.push(String(req.url));
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });

    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  });

  return proxy;
};

describe('shelf search (integration)', () => {
  let app: INestApplication;
  let db: DataSource;
  let http: () => ReturnType<typeof request>;
  let server: Server;
  let proxy: Server;
  let proxyUrl: string;
  const tunnels: string[] = [];
  let base: string;
  let saved: Record<string, unknown>[] = [];

  const users: number[] = [];
  let member: number;
  let other: number;
  let admin: number;

  const makeUser = async (role = 'user'): Promise<number> => {
    const username = `shelfsearch_${Date.now()}_${users.length}`;

    await db.query(
      `INSERT INTO user (username, password, email, role, is_activated, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, NOW(), NOW())`,
      [username, await bcrypt.hash('x', 4), `${username}@example.com`, role],
    );

    const [row] = await db.query('SELECT LAST_INSERT_ID() AS id');
    users.push(Number(row.id));

    return Number(row.id);
  };

  const search = (uid: number) =>
    http().get('/api/shelf/search?q=Куджо').set(authHeader(uid));

  beforeAll(async () => {
    app = await createTestApp();
    db = getDataSource(app);
    http = () => request(app.getHttpServer());

    member = await makeUser();
    other = await makeUser();
    admin = await makeUser('admin');

    for (const uid of [member, other]) {
      await http()
        .patch('/api/auth/preferences')
        .set(authHeader(uid))
        .send({ shelf: true })
        .expect(200);
    }

    server = catalog();
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    proxy = tunnel(tunnels);
    await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));
    proxyUrl = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;

    saved = await db.query('SELECT * FROM book_fetcher');

    // Only the local catalog: a dead mirror first, then the live one.
    await db.query('UPDATE book_fetcher SET enabled = 0');
    await http()
      .patch('/api/admin/book-fetchers/flibusta')
      .set(authHeader(admin, 'admin'))
      .send({
        enabled: true,
        addresses: ['http://127.0.0.1:1', base],
        proxy_url: proxyUrl,
        settings: { formats: 'fb2' },
      })
      .expect(200);
  });

  afterAll(async () => {
    for (const row of saved) {
      await db.query(
        `UPDATE book_fetcher SET enabled = ?, addresses = ?, last_working_address = ?,
           proxy_url = ?, credential = ?, settings = ? WHERE type = ?`,
        [
          row.enabled,
          row.addresses,
          row.last_working_address,
          row.proxy_url,
          row.credential,
          row.settings,
          row.type,
        ],
      );
    }

    await db.query(
      `DELETE FROM user_profile WHERE userId IN (${users.map(() => '?').join(',')})`,
      users,
    );
    await db.query(
      `DELETE FROM user WHERE id IN (${users.map(() => '?').join(',')})`,
      users,
    );

    for (const it of [server, proxy]) {
      it.closeAllConnections();
      await new Promise<void>((resolve) => it.close(() => resolve()));
    }
    await app.close();
  });

  it('is closed to guests', async () => {
    await http().get('/api/shelf/search?q=Куджо').expect(404);
    await http().post('/api/shelf/download').send({ token: 'x' }).expect(404);
  });

  it('is closed to members who never turned the shelf on', async () => {
    await http()
      .get('/api/shelf/search?q=Куджо')
      .set(authHeader(admin, 'admin'))
      .expect(404);
    await http()
      .get('/api/shelf/search?q=a&q=b')
      .set(authHeader(member))
      .expect(400);
  });

  it('finds through the mirror that answers and remembers it', async () => {
    const { body } = await search(member).expect(200);

    expect(body.errors).toEqual([]);
    expect(body.releases[0]).toMatchObject({
      fetcher: 'flibusta',
      fetcher_label: 'Флибуста',
      title: 'Куджо',
      author: 'Кинг Стивен',
      format: 'fb2',
      size: 1024,
      language: 'ru',
    });

    const [row] = await db.query(
      "SELECT last_working_address FROM book_fetcher WHERE type = 'flibusta'",
    );

    expect(row.last_working_address).toBe(base);
  });

  it('narrows a search to one language', async () => {
    const ru = await http()
      .get('/api/shelf/search?q=Куджо&lang=ru')
      .set(authHeader(member))
      .expect(200);

    expect(ru.body.releases.map((it: { title: string }) => it.title)).toEqual([
      'Куджо',
    ]);

    const en = await http()
      .get('/api/shelf/search?q=Куджо&lang=en')
      .set(authHeader(member))
      .expect(200);

    expect(en.body.releases).toEqual([]);

    await http()
      .get('/api/shelf/search?q=Куджо&lang=xx')
      .set(authHeader(member))
      .expect(400);
  });

  it('downloads a found book through the backend, keeping nothing', async () => {
    const { body } = await search(member).expect(200);

    expect(body.releases[0].download_url).toBeNull();
    tunnels.length = 0;

    const response = await http()
      .post('/api/shelf/download')
      .set(authHeader(member))
      .send({ token: body.releases[0].token })
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);

    expect((response.body as Buffer).toString()).toBe('PK book bytes');
    expect(response.headers['content-disposition']).toBe(
      `attachment; filename*=UTF-8''${encodeURIComponent('Кинг Стивен - Куджо.fb2.zip')}`,
    );
    // Fetched through the catalog's proxy, as a member could not.
    expect(tunnels.length).toBeGreaterThan(0);
  });

  it('hands out direct links for catalogs without a proxy', async () => {
    await http()
      .patch('/api/admin/book-fetchers/flibusta')
      .set(authHeader(admin, 'admin'))
      .send({ proxy_url: '' })
      .expect(200);

    try {
      const { body } = await search(member).expect(200);

      expect(body.releases[0].download_url).toBe(`${base}/b/1/fb2`);

      await http()
        .post('/api/shelf/download')
        .set(authHeader(member))
        .send({ token: body.releases[0].token })
        .expect(400);
    } finally {
      await http()
        .patch('/api/admin/book-fetchers/flibusta')
        .set(authHeader(admin, 'admin'))
        .send({ proxy_url: proxyUrl })
        .expect(200);
    }
  });

  it('refuses a forged or foreign token', async () => {
    const { body } = await search(member).expect(200);

    await http()
      .post('/api/shelf/download')
      .set(authHeader(other))
      .send({ token: body.releases[0].token })
      .expect(400);
    await http()
      .post('/api/shelf/download')
      .set(authHeader(member))
      .send({ token: `${body.releases[0].token}x` })
      .expect(400);
  });

  it('refuses a file past the cap with a readable error', async () => {
    const { body } = await search(member).expect(200);
    const huge = body.releases.find(
      (it: { title: string }) => it.title === 'Огромная',
    );

    const { body: error } = await http()
      .post('/api/shelf/download')
      .set(authHeader(member))
      .send({ token: huge.token })
      .expect(413);

    expect(error.message).toBe('Файл больше 20 МБ');
  });

  it('keeps catalog settings to admins, and validates them', async () => {
    await http()
      .get('/api/admin/book-fetchers')
      .set(authHeader(member))
      .expect(404);

    const { body } = await http()
      .get('/api/admin/book-fetchers')
      .set(authHeader(admin, 'admin'))
      .expect(200);

    expect(body.fetchers.map((it: { type: string }) => it.type).sort()).toEqual(
      ['flibusta', 'inpx-web', 'libgen'],
    );
    expect(JSON.stringify(body)).not.toContain('"credential"');

    await http()
      .patch('/api/admin/book-fetchers/flibusta')
      .set(authHeader(admin, 'admin'))
      .send({ addresses: ['ftp://nope'] })
      .expect(400);
    await http()
      .patch('/api/admin/book-fetchers/flibusta')
      .set(authHeader(admin, 'admin'))
      .send({ proxy_url: 'gopher://x' })
      .expect(400);
    await http()
      .patch('/api/admin/book-fetchers/inpx-web')
      .set(authHeader(admin, 'admin'))
      .send({ addresses: ['https://a.example', 'https://b.example'] })
      .expect(400);
    await http()
      .patch('/api/admin/book-fetchers/flibusta')
      .set(authHeader(admin, 'admin'))
      .send({ addresses: ['https://flibusta.example/opds'] })
      .expect(400);
    await http()
      .patch('/api/admin/book-fetchers/constructor')
      .set(authHeader(admin, 'admin'))
      .send({})
      .expect(404);

    // A proxy password is never shown, and saving the masked form keeps it.
    await http()
      .patch('/api/admin/book-fetchers/libgen')
      .set(authHeader(admin, 'admin'))
      .send({ proxy_url: 'socks5://user:secret@127.0.0.1:1080' })
      .expect(200);

    const masked = await http()
      .patch('/api/admin/book-fetchers/libgen')
      .set(authHeader(admin, 'admin'))
      .send({ proxy_url: 'socks5://user:***@127.0.0.1:1080' })
      .expect(200);

    expect(masked.body.fetcher.proxy_url).toBe(
      'socks5://user:***@127.0.0.1:1080',
    );

    const [libgen] = await db.query(
      "SELECT proxy_url FROM book_fetcher WHERE type = 'libgen'",
    );

    expect(libgen.proxy_url).toBe('socks5://user:secret@127.0.0.1:1080');

    // Editing the rest keeps the masked password as it was stored.
    await http()
      .patch('/api/admin/book-fetchers/libgen')
      .set(authHeader(admin, 'admin'))
      .send({ proxy_url: 'socks5://user:***@127.0.0.1:1081' })
      .expect(200);

    const [moved] = await db.query(
      "SELECT proxy_url FROM book_fetcher WHERE type = 'libgen'",
    );

    expect(moved.proxy_url).toBe('socks5://user:secret@127.0.0.1:1081');

    const tested = await http()
      .post('/api/admin/book-fetchers/flibusta/test')
      .set(authHeader(admin, 'admin'))
      .expect(201);

    expect(
      tested.body.results.map((it: { success: boolean }) => it.success),
    ).toEqual([false, true]);
  });
});
