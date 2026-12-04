import { mkdtempSync } from 'fs';
import { createServer, type Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { join } from 'path';

// Point uploads at a scratch directory before anything reads the config.
process.env.UPLOADS_PATH = mkdtempSync(join(tmpdir(), 'vault-shelf-spec-'));
process.env.UPLOADS_OUTPUT_WEBP = 'false';

import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { strToU8, zipSync } from 'fflate';
import request from 'supertest';
import type { DataSource } from 'typeorm';

import { ShelfBackfillService } from '../src/modules/shelf/shelf-backfill.service';
import { ShelfRequestsService } from '../src/modules/shelf/shelf-requests.service';

import { authHeader, createTestApp, getDataSource } from './helpers/app';
import { deleteFiles, makeFile } from './helpers/fixtures';

const FB2 = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">
  <description>
    <title-info>
      <author><first-name>Стивен</first-name><last-name>Кинг</last-name></author>
      <book-title>Куджо</book-title>
    </title-info>
  </description>
  <body><section><p>Текст.</p></section></body>
</FictionBook>`;

/** A one-book Flibusta: root, flat search, and a zipped fb2 download. */
const catalog = (): Server =>
  createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');

    if (url.pathname === '/opds/search') {
      res.end(`<feed><title>Результат поиска</title>
<entry><title>Куджо</title><author><name>Кинг Стивен</name></author>
<dc:language>ru</dc:language><content type="text/html">Размер: 1 Kb</content>
<link href="/b/1/fb2" rel="http://opds-spec.org/acquisition/open-access" type="application/fb2+zip"/>
</entry></feed>`);
      return;
    }

    if (url.pathname === '/b/1/fb2') {
      res.end(Buffer.from(zipSync({ 'kujo.fb2': strToU8(FB2) })));
      return;
    }

    res.end(
      '<feed><title>Flibusta</title><link href="/opds/search?searchTerm={searchTerms}" rel="search"/></feed>',
    );
  });

describe('shelf (integration)', () => {
  let app: INestApplication;
  let db: DataSource;
  let http: () => ReturnType<typeof request>;
  let server: Server;
  let flibustaBefore: Record<string, unknown>;

  const users: number[] = [];
  const files: number[] = [];
  let owner: number;
  let other: number;
  let admin: number;

  const makeUser = async (role = 'user'): Promise<number> => {
    const username = `shelfspec_${Date.now()}_${users.length}`;

    await db.query(
      `INSERT INTO user (username, password, email, role, is_activated, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, NOW(), NOW())`,
      [username, await bcrypt.hash('x', 4), `${username}@example.com`, role],
    );

    const [row] = await db.query('SELECT LAST_INSERT_ID() AS id');
    users.push(Number(row.id));

    return Number(row.id);
  };

  const document = async (uid: number): Promise<number> => {
    const id = await makeFile(db, uid, 'document', {
      metadata: {
        document_format: 'fb2',
        document_title: 'Пикник на обочине',
        document_author: 'Стругацкие',
      },
    });

    files.push(id);

    return id;
  };

  const fileOf = async (bookId: number): Promise<number> =>
    Number(
      (
        await db.query('SELECT fileId FROM node_files_file WHERE nodeId = ?', [
          bookId,
        ])
      )[0].fileId,
    );

  beforeAll(async () => {
    app = await createTestApp();
    db = getDataSource(app);
    http = () => request(app.getHttpServer());

    owner = await makeUser();
    other = await makeUser();
    admin = await makeUser('admin');

    server = catalog();
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );

    [flibustaBefore] = await db.query(
      "SELECT * FROM book_fetcher WHERE type = 'flibusta'",
    );
  });

  afterAll(async () => {
    if (flibustaBefore) {
      await db.query(
        `UPDATE book_fetcher SET enabled = ?, addresses = ?, last_working_address = ?, proxy_url = ?, settings = ?
         WHERE type = 'flibusta'`,
        [
          flibustaBefore.enabled,
          flibustaBefore.addresses,
          flibustaBefore.last_working_address,
          flibustaBefore.proxy_url,
          flibustaBefore.settings,
        ],
      );
    }

    const nodes = (
      await db.query(
        `SELECT id FROM node WHERE userId IN (${users.map(() => '?').join(',')})`,
        users,
      )
    ).map((row: { id: number }) => Number(row.id));
    const nodeFiles = nodes.length
      ? (
          await db.query(
            `SELECT fileId FROM node_files_file WHERE nodeId IN (${nodes.map(() => '?').join(',')})`,
            nodes,
          )
        ).map((row: { fileId: number }) => Number(row.fileId))
      : [];

    if (nodes.length) {
      await db.query(
        `DELETE FROM node_files_file WHERE nodeId IN (${nodes.map(() => '?').join(',')})`,
        nodes,
      );
      await db.query(
        `DELETE FROM node WHERE id IN (${nodes.map(() => '?').join(',')})`,
        nodes,
      );
    }

    await deleteFiles(db, [...files, ...nodeFiles]);
    await db.query(
      `DELETE FROM book_request WHERE user_id IN (${users.map(() => '?').join(',')})`,
      users,
    );
    await db.query(
      `DELETE FROM file WHERE userId IN (${users.map(() => '?').join(',')})`,
      users,
    );
    await db.query(
      `DELETE FROM user WHERE id IN (${users.map(() => '?').join(',')})`,
      users,
    );

    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await app.close();
  });

  describe('books', () => {
    let privateBook: number;
    let publicBook: number;

    it('wraps an uploaded document into a book', async () => {
      const { body } = await http()
        .post('/api/shelf/books')
        .set(authHeader(owner))
        .send({ file_id: await document(owner), is_public: false })
        .expect(201);

      privateBook = body.book.id;
      expect(body.book).toMatchObject({
        title: 'Пикник на обочине',
        author: 'Стругацкие',
        is_public: false,
        has_custom_cover: false,
        cover: null,
        user: { id: owner },
      });

      const [row] = await db.query('SELECT type FROM node WHERE id = ?', [
        privateBook,
      ]);
      expect(row.type).toBe('document');
    });

    it('refuses someone else’s file and a file already on the shelf', async () => {
      const foreign = await document(other);

      await http()
        .post('/api/shelf/books')
        .set(authHeader(owner))
        .send({ file_id: foreign, is_public: true })
        .expect(400);

      const [{ fileId }] = await db.query(
        'SELECT fileId FROM node_files_file WHERE nodeId = ?',
        [privateBook],
      );

      await http()
        .post('/api/shelf/books')
        .set(authHeader(owner))
        .send({ file_id: fileId, is_public: true })
        .expect(400);
    });

    it('lists own books in mine and only published ones in shared', async () => {
      const { body: created } = await http()
        .post('/api/shelf/books')
        .set(authHeader(owner))
        .send({ file_id: await document(owner), is_public: true })
        .expect(201);

      publicBook = created.book.id;

      const mine = await http()
        .get('/api/shelf/books?scope=mine')
        .set(authHeader(owner))
        .expect(200);
      const ids = mine.body.books.map((it: { id: number }) => it.id);

      expect(ids).toEqual(expect.arrayContaining([privateBook, publicBook]));

      const shared = await http()
        .get('/api/shelf/books?scope=shared&limit=100')
        .set(authHeader(other))
        .expect(200);
      const sharedIds = shared.body.books.map((it: { id: number }) => it.id);

      expect(sharedIds).toContain(publicBook);
      expect(sharedIds).not.toContain(privateBook);
    });

    it('shows a private book to its owner alone', async () => {
      const { body } = await http()
        .get(`/api/documents/${await fileOf(privateBook)}`)
        .set(authHeader(owner))
        .expect(200);

      expect(body.document).toMatchObject({
        can_edit: true,
        shelf: { book_id: privateBook, is_public: false, is_owner: true },
      });

      await http()
        .get(`/api/documents/${await fileOf(privateBook)}`)
        .set(authHeader(other))
        .expect(404);
      await http()
        .get(`/api/documents/${await fileOf(publicBook)}`)
        .set(authHeader(other))
        .expect(200);
    });

    it('lets the uploader edit and the owner publish, and no one else', async () => {
      const file = await fileOf(privateBook);
      const { body } = await http()
        .patch(`/api/documents/${file}`)
        .set(authHeader(owner))
        .send({ title: 'Пикник', author: 'А. и Б. Стругацкие' })
        .expect(200);

      expect(body.document).toMatchObject({
        title: 'Пикник',
        author: 'А. и Б. Стругацкие',
      });

      const { body: published } = await http()
        .patch(`/api/shelf/books/${privateBook}`)
        .set(authHeader(owner))
        .send({ is_public: true })
        .expect(200);

      expect(published.book).toMatchObject({
        title: 'Пикник',
        is_public: true,
      });

      await http()
        .patch(`/api/documents/${file}`)
        .set(authHeader(other))
        .send({ title: 'Чужое' })
        .expect(404);
      await http()
        .patch(`/api/shelf/books/${privateBook}`)
        .set(authHeader(other))
        .send({ is_public: false })
        .expect(404);
      await http()
        .delete(`/api/shelf/books/${privateBook}`)
        .set(authHeader(other))
        .expect(404);
    });

    it('lets the uploader edit description, year, language and genres', async () => {
      const file = await fileOf(privateBook);
      const { body } = await http()
        .patch(`/api/documents/${file}`)
        .set(authHeader(owner))
        .send({
          description: 'Зона и сталкеры.',
          year: '1972',
          language: 'ru',
          genres: ['Фантастика', 'фантастика', 'Классика'],
        })
        .expect(200);

      expect(body.document).toMatchObject({
        description: 'Зона и сталкеры.',
        year: '1972',
        language: 'ru',
        genres: ['Фантастика', 'Классика'],
      });

      await http()
        .patch(`/api/documents/${file}`)
        .set(authHeader(owner))
        .send({ title: 'Не сохранится', year: 'давно' })
        .expect(400);

      const { body: unchanged } = await http()
        .get(`/api/documents/${file}`)
        .set(authHeader(owner))
        .expect(200);

      expect(unchanged.document.title).not.toBe('Не сохранится');
    });

    it('takes an uploaded image as the cover and drops it again', async () => {
      const image = await makeFile(db, owner, 'image');
      files.push(image);

      const set = await http()
        .patch(`/api/shelf/books/${publicBook}`)
        .set(authHeader(owner))
        .send({ cover_id: image })
        .expect(200);

      expect(set.body.book.has_custom_cover).toBe(true);
      expect(set.body.book.cover).toContain('uploads/spec');

      const dropped = await http()
        .patch(`/api/shelf/books/${publicBook}`)
        .set(authHeader(owner))
        .send({ cover_id: null })
        .expect(200);

      expect(dropped.body.book.has_custom_cover).toBe(false);
    });

    it('reads details out of stored books that lack them', async () => {
      const book = FB2.replace(
        '<book-title>Куджо</book-title>',
        `<book-title>Куджо</book-title><genre>thriller</genre>
      <annotation><p>Сенбернар.</p></annotation><date>1981</date><lang>ru</lang>`,
      );
      const { body: uploaded } = await http()
        .post('/api/upload/nodes/document')
        .set(authHeader(owner))
        .attach('file', Buffer.from(book), {
          filename: 'kujo.fb2',
          contentType: 'application/octet-stream',
        })
        .expect(201);

      files.push(uploaded.id);
      expect(uploaded.metadata).toMatchObject({
        document_year: '1981',
        document_genres: ['Триллер'],
      });

      const { body } = await http()
        .post('/api/shelf/books')
        .set(authHeader(owner))
        .send({ file_id: uploaded.id, is_public: false })
        .expect(201);

      // As stored before details were read; the author's edit must survive.
      await db.query('UPDATE file SET metadata = ? WHERE id = ?', [
        JSON.stringify({
          document_format: 'fb2',
          document_title: 'Куджо',
          document_author: 'Кинг',
          document_language: 'en',
        }),
        uploaded.id,
      ]);

      await app.get(ShelfBackfillService).run();

      const { body: after } = await http()
        .get('/api/shelf/books?scope=mine&limit=100')
        .set(authHeader(owner))
        .expect(200);

      expect(
        after.books.find((it: { id: number }) => it.id === body.book.id),
      ).toMatchObject({
        description: 'Сенбернар.',
        year: '1981',
        genres: ['Триллер'],
        language: 'en',
        author: 'Кинг',
      });
    });

    it('suggests genres from the shelf and the standard list', async () => {
      const { body } = await http()
        .get('/api/shelf/genres?search=трил&exclude=Фэнтези')
        .set(authHeader(owner))
        .expect(200);

      expect(body.genres[0]).toBe('Триллер');

      const fantasy = await http()
        .get('/api/shelf/genres?search=фэнт&exclude=Фэнтези')
        .set(authHeader(owner))
        .expect(200);

      expect(fantasy.body.genres).not.toContain('Фэнтези');
      expect(fantasy.body.genres).toContain('Городское фэнтези');
    });

    it('keeps books off node pages and feeds', async () => {
      await http()
        .get(`/api/nodes/${publicBook}`)
        .set(authHeader(owner))
        .expect(404);

      const lab = await http()
        .get('/api/nodes/lab?limit=100')
        .set(authHeader(owner))
        .expect(200);

      expect(
        lab.body.nodes.map((it: { node: { id: number } }) => it.node.id),
      ).not.toContain(publicBook);
    });

    it('deletes for the owner', async () => {
      await http()
        .delete(`/api/shelf/books/${publicBook}`)
        .set(authHeader(owner))
        .expect(204);

      const shared = await http()
        .get('/api/shelf/books?scope=shared&limit=100')
        .set(authHeader(other))
        .expect(200);

      expect(
        shared.body.books.map((it: { id: number }) => it.id),
      ).not.toContain(publicBook);
    });

    it('keeps unattached and deleted private books to their owner', async () => {
      const id = await document(other);

      await http()
        .get(`/api/documents/${id}`)
        .set(authHeader(other))
        .expect(200);
      await http()
        .get(`/api/documents/${id}`)
        .set(authHeader(owner))
        .expect(404);
      await http().get(`/api/documents/${id}`).expect(404);

      const { body } = await http()
        .post('/api/shelf/books')
        .set(authHeader(other))
        .send({ file_id: await document(other), is_public: false })
        .expect(201);
      const file = await fileOf(body.book.id);

      await http()
        .delete(`/api/shelf/books/${body.book.id}`)
        .set(authHeader(other))
        .expect(204);
      await http()
        .get(`/api/documents/${file}`)
        .set(authHeader(owner))
        .expect(404);

      const image = await makeFile(db, owner, 'image');
      files.push(image);

      await http()
        .get(`/api/documents/${image}`)
        .set(authHeader(owner))
        .expect(404);
    });

    it('copies a comment’s document onto a member’s shelf', async () => {
      const upload = await http()
        .post('/api/upload/nodes/document')
        .set(authHeader(other))
        .attach('file', Buffer.from(FB2), {
          filename: 'kujo.fb2',
          contentType: 'application/octet-stream',
        })
        .expect(201);
      const source = upload.body.id;

      files.push(source);

      await http()
        .patch(`/api/documents/${source}`)
        .set(authHeader(other))
        .send({ genres: ['Ужасы'] })
        .expect(200);

      // Not in a comment yet: nothing to take.
      await http()
        .post(`/api/documents/${source}/shelf`)
        .set(authHeader(owner))
        .expect(404);

      await db.query(
        `INSERT INTO node (title, type, blocks, files_order, is_public, is_promoted, is_heroic, created_at, updated_at, userId)
         VALUES ('shelf spec', 'text', '[]', '', 1, 1, 0, NOW(), NOW(), ?)`,
        [other],
      );
      const [{ id: nodeId }] = await db.query('SELECT LAST_INSERT_ID() AS id');
      await db.query(
        `INSERT INTO comment (text, files_order, nodeId, userId, created_at, updated_at)
         VALUES ('книга', ?, ?, ?, NOW(), NOW())`,
        [String(source), nodeId, other],
      );
      const [{ id: commentId }] = await db.query(
        'SELECT LAST_INSERT_ID() AS id',
      );
      await db.query(
        'INSERT INTO comment_files_file (commentId, fileId) VALUES (?, ?)',
        [commentId, source],
      );

      let copyBook: number | null = null;

      try {
        const before = await http()
          .get(`/api/documents/${source}`)
          .set(authHeader(owner))
          .expect(200);

        expect(before.body.document).toMatchObject({
          can_edit: false,
          can_shelve: true,
          shelf: null,
          shelf_copy_id: null,
        });

        const { body } = await http()
          .post(`/api/documents/${source}/shelf`)
          .set(authHeader(owner))
          .expect(201);

        files.push(body.document.id);
        copyBook = body.document.shelf.book_id;

        expect(body.document.id).not.toBe(source);
        expect(body.document).toMatchObject({
          title: 'Куджо',
          genres: ['Ужасы'],
          user: { id: owner },
          can_edit: true,
          shelf: { is_public: false, is_owner: true },
        });

        const original = await http()
          .get(`/api/documents/${source}`)
          .set(authHeader(owner))
          .expect(200);

        expect(original.body.document).toMatchObject({
          shelf: null,
          shelf_copy_id: body.document.id,
          can_shelve: false,
        });

        await http()
          .post(`/api/documents/${source}/shelf`)
          .set(authHeader(owner))
          .expect(400);
      } finally {
        await db.query('DELETE FROM comment_files_file WHERE commentId = ?', [
          commentId,
        ]);
        await db.query('DELETE FROM comment WHERE id = ?', [commentId]);
        await db.query('DELETE FROM node WHERE id = ?', [nodeId]);

        if (copyBook) {
          await db.query('DELETE FROM node_files_file WHERE nodeId = ?', [
            copyBook,
          ]);
          await db.query('DELETE FROM node WHERE id = ?', [copyBook]);
        }
      }
    });

    it('is closed to guests', async () => {
      await http().get('/api/shelf/books').expect(404);
    });
  });

  describe('fetchers admin', () => {
    it('is hidden from non-admins', async () => {
      await http()
        .get('/api/admin/book-fetchers')
        .set(authHeader(owner))
        .expect(404);
    });

    it('lists every catalog without credentials', async () => {
      const { body } = await http()
        .get('/api/admin/book-fetchers')
        .set(authHeader(admin, 'admin'))
        .expect(200);

      expect(
        body.fetchers.map((it: { type: string }) => it.type).sort(),
      ).toEqual(['flibusta', 'inpx-web', 'libgen']);
      expect(JSON.stringify(body)).not.toContain('"credential"');
    });

    it('validates addresses and proxies', async () => {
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
    });
  });

  describe('search and requests', () => {
    let base: string;

    beforeAll(async () => {
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

      // Only the local catalog answers: a dead mirror first, then the live one.
      await db.query(
        "UPDATE book_fetcher SET enabled = 0 WHERE type <> 'flibusta'",
      );
      await http()
        .patch('/api/admin/book-fetchers/flibusta')
        .set(authHeader(admin, 'admin'))
        .send({
          enabled: true,
          addresses: ['http://127.0.0.1:1', base],
          proxy_url: '',
          settings: { formats: 'fb2' },
        })
        .expect(200);
    });

    afterAll(async () => {
      await db.query(
        "UPDATE book_fetcher SET enabled = 1 WHERE type = 'inpx-web'",
      );
    });

    it('finds through the mirror that answers and remembers it', async () => {
      const { body } = await http()
        .get('/api/shelf/search?q=Куджо')
        .set(authHeader(owner))
        .expect(200);

      expect(body.errors).toEqual([]);
      expect(body.releases).toHaveLength(1);
      expect(body.releases[0]).toMatchObject({
        fetcher: 'flibusta',
        title: 'Куджо',
        author: 'Кинг Стивен',
        format: 'fb2',
        size: 1024,
      });

      const [row] = await db.query(
        "SELECT last_working_address FROM book_fetcher WHERE type = 'flibusta'",
      );
      expect(row.last_working_address).toBe(base);
    });

    it('refuses a forged or foreign token', async () => {
      const { body } = await http()
        .get('/api/shelf/search?q=Куджо')
        .set(authHeader(owner))
        .expect(200);

      await http()
        .post('/api/shelf/requests')
        .set(authHeader(other))
        .send({ query: 'Куджо', token: body.releases[0].token })
        .expect(400);
      await http()
        .post('/api/shelf/requests')
        .set(authHeader(owner))
        .send({ query: 'Куджо', token: `${body.releases[0].token}x` })
        .expect(400);
    });

    it('downloads a request into a private book', async () => {
      const { body } = await http()
        .get('/api/shelf/search?q=Куджо')
        .set(authHeader(owner))
        .expect(200);

      const created = await http()
        .post('/api/shelf/requests')
        .set(authHeader(owner))
        .send({ query: 'Куджо', token: body.releases[0].token })
        .expect(201);

      const id = created.body.request.id;

      expect(created.body.request.release).toMatchObject({
        title: 'Куджо',
        fetcher: 'flibusta',
      });

      await app.get(ShelfRequestsService).tick();

      let status = '';
      let nodeId: number | null = null;

      for (let attempt = 0; attempt < 50 && status !== 'done'; attempt += 1) {
        const [row] = await db.query(
          'SELECT status, node_id, error FROM book_request WHERE id = ?',
          [id],
        );

        status = row.status;
        nodeId = row.node_id;

        if (status === 'failed') {
          throw new Error(row.error);
        }

        if (status !== 'done') {
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }

      expect(status).toBe('done');

      const mine = await http()
        .get('/api/shelf/books?scope=mine')
        .set(authHeader(owner))
        .expect(200);
      const book = mine.body.books.find(
        (it: { id: number }) => it.id === nodeId,
      );

      expect(book).toMatchObject({
        title: 'Куджо',
        author: 'Стивен Кинг',
        is_public: false,
      });
      expect(book.file.metadata.document_format).toBe('fb2.zip');

      const open = await http()
        .get('/api/shelf/requests')
        .set(authHeader(owner))
        .expect(200);

      expect(
        open.body.requests.map((it: { id: number }) => it.id),
      ).not.toContain(id);
    });

    it('changes the source of a failed request and withdraws it', async () => {
      const { body } = await http()
        .get('/api/shelf/search?q=Куджо')
        .set(authHeader(other))
        .expect(200);
      const token = body.releases[0].token;

      const created = await http()
        .post('/api/shelf/requests')
        .set(authHeader(other))
        .send({ query: 'Куджо', token })
        .expect(201);
      const id = created.body.request.id;

      await db.query(
        "UPDATE book_request SET status = 'failed', error = 'down' WHERE id = ?",
        [id],
      );

      const changed = await http()
        .patch(`/api/shelf/requests/${id}`)
        .set(authHeader(other))
        .send({ token })
        .expect(200);

      expect(changed.body.request.error).toBeNull();

      await db.query("UPDATE book_request SET status = 'failed' WHERE id = ?", [
        id,
      ]);
      await http()
        .delete(`/api/shelf/requests/${id}`)
        .set(authHeader(owner))
        .expect(404);
      await http()
        .delete(`/api/shelf/requests/${id}`)
        .set(authHeader(other))
        .expect(204);
    });
  });
});
