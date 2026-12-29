import { mkdtempSync } from 'fs';
import { readdir, readFile, stat } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

// Point uploads at a scratch directory before anything reads the config.
const UPLOAD_ROOT = mkdtempSync(join(tmpdir(), 'vault-upload-spec-'));
process.env.UPLOADS_PATH = UPLOAD_ROOT;
process.env.UPLOADS_OUTPUT_WEBP = 'false';

import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';
import request from 'supertest';
import type { DataSource } from 'typeorm';

import { generateUploadName } from '../src/modules/upload/upload.paths';
import { UploadService } from '../src/modules/upload/upload.service';

import { authHeader, createTestApp, getDataSource } from './helpers/app';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#f00"/></svg>';

describe('upload and static (integration)', () => {
  let app: INestApplication;
  let db: DataSource;
  let http: () => ReturnType<typeof request>;

  let userId: number;
  const fileIds: number[] = [];

  /** A solid-colour PNG, so the dominant colour is predictable. */
  const png = (width = 40, height = 30, colour = { r: 18, g: 52, b: 86 }) =>
    sharp({
      create: { width, height, channels: 3, background: colour },
    })
      .png()
      .toBuffer();

  /**
   * A landscape JPEG tagged with EXIF orientation 6, i.e. one a camera shot in
   * portrait: stored 120x60, but meant to be displayed 60x120.
   */
  const rotatedJpeg = () =>
    sharp({
      create: {
        width: 120,
        height: 60,
        channels: 3,
        background: { r: 200, g: 30, b: 30 },
      },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

  const upload = (
    target: string,
    type: string,
    contents: Buffer,
    filename: string,
    contentType: string,
  ) =>
    http()
      .post(`/api/upload/${target}/${type}`)
      .set(authHeader(userId))
      .attach('file', contents, { filename, contentType });

  beforeAll(async () => {
    app = await createTestApp();
    db = getDataSource(app);
    http = () => request(app.getHttpServer());

    const username = `upspec_${Date.now()}`;
    await db.query(
      `INSERT INTO user (username, password, email, role, is_activated, created_at, updated_at)
       VALUES (?, ?, ?, 'user', 1, NOW(), NOW())`,
      [username, await bcrypt.hash('x', 4), `${username}@example.com`],
    );
    const [row] = await db.query('SELECT id FROM user WHERE username = ?', [
      username,
    ]);
    userId = Number(row.id);
  });

  afterAll(async () => {
    for (const id of fileIds) {
      await db.query('DELETE FROM file WHERE id = ?', [id]);
    }
    await db.query('DELETE FROM file WHERE userId = ?', [userId]);
    await db.query('DELETE FROM user WHERE id = ?', [userId]);
    await app.close();
  });

  describe('a cancelled upload', () => {
    /** Every file under the upload root, whatever its directory. */
    const storedFiles = async () =>
      (await readdir(UPLOAD_ROOT, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();

    const rowCount = async () => {
      const [row] = await db.query(
        'SELECT COUNT(*) AS count FROM file WHERE userId = ?',
        [userId],
      );
      return Number(row.count);
    };

    const store = async (signal: AbortSignal) =>
      app
        .get(UploadService)
        .store(
          await png(),
          'cancelled.png',
          'image/png',
          'image',
          'nodes',
          { id: userId } as never,
          signal,
        );

    afterEach(() => jest.restoreAllMocks());

    it('leaves nothing when cancelled before it is stored', async () => {
      const before = await storedFiles();

      await expect(store(AbortSignal.abort())).rejects.toThrow();

      expect(await storedFiles()).toEqual(before);
      expect(await rowCount()).toBe(0);
    });

    it('takes back the row and the file when cancelled after both exist', async () => {
      const before = await storedFiles();
      const controller = new AbortController();

      jest
        .spyOn(app.get(UploadService) as any, 'maybeWriteWebp')
        .mockImplementation(async () => {
          expect(await rowCount()).toBe(1);
          controller.abort();
        });

      await expect(store(controller.signal)).rejects.toThrow();

      expect(await storedFiles()).toEqual(before);
      expect(await rowCount()).toBe(0);
    });

    it('is noticed when the client hangs up during processing', async () => {
      const before = await storedFiles();
      const service = app.get(UploadService);
      const pending = upload(
        'nodes',
        'image',
        await png(),
        'hangup.png',
        'image/png',
      );

      const store = jest.spyOn(service, 'store');
      jest
        .spyOn(service as any, 'extractMetadata')
        .mockImplementation(async () => {
          const signal = store.mock.calls[0][6]!;
          const aborted = new Promise((resolve) =>
            signal.addEventListener('abort', resolve, { once: true }),
          );
          pending.abort();
          await aborted;
          return {};
        });

      pending.end(() => undefined);

      while (!store.mock.results.length) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      await expect(store.mock.results[0].value).rejects.toThrow();

      expect(await storedFiles()).toEqual(before);
      expect(await rowCount()).toBe(0);
    });
  });

  describe('POST /upload/:target/:type', () => {
    it('answers 201 with the shallow file shape', async () => {
      const { body } = await upload(
        'nodes',
        'image',
        await png(),
        'pic.png',
        'image/png',
      ).expect(201);

      fileIds.push(body.id);
      expect(Object.keys(body).sort()).toEqual([
        'id',
        'metadata',
        'mime',
        'size',
        'type',
        'url',
      ]);
    });

    it('stores the documented path scheme', async () => {
      const { body } = await upload(
        'nodes',
        'image',
        await png(),
        'pic.png',
        'image/png',
      ).expect(201);

      fileIds.push(body.id);
      const [row] = await db.query(
        'SELECT name, orig_name, path, full_path, url FROM file WHERE id = ?',
        [body.id],
      );

      const now = new Date();
      const expectedDir = `uploads/${now.getFullYear()}/${now.getMonth() + 1}/image`;

      expect(row.path).toBe(expectedDir);
      expect(row.orig_name).toBe('pic.png');
      expect(row.name).toMatch(/^pic-\d{10}\.png$/);
      expect(row.full_path).toBe(`${expectedDir}/${row.name}`);
      expect(row.url).toBe(`REMOTE_CURRENT://${expectedDir}/${row.name}`);
    });

    it('writes the bytes to disk unchanged', async () => {
      const contents = await png();
      const { body } = await upload(
        'nodes',
        'image',
        contents,
        'exact.png',
        'image/png',
      ).expect(201);

      fileIds.push(body.id);
      const [row] = await db.query(
        'SELECT full_path, size FROM file WHERE id = ?',
        [body.id],
      );

      const onDisk = await readFile(join(UPLOAD_ROOT, row.full_path));
      expect(onDisk.equals(contents)).toBe(true);
      expect(Number(row.size)).toBe(contents.length);
    });

    /** A fresh upload has no target until a node or comment claims it. */
    it('leaves target unset', async () => {
      const { body } = await upload(
        'nodes',
        'image',
        await png(),
        'pic.png',
        'image/png',
      ).expect(201);

      fileIds.push(body.id);
      const [row] = await db.query('SELECT target FROM file WHERE id = ?', [
        body.id,
      ]);
      expect(row.target).toBeNull();
    });

    it('records image dimensions and a dominant colour', async () => {
      const { body } = await upload(
        'nodes',
        'image',
        await png(40, 30, { r: 18, g: 52, b: 86 }),
        'colour.png',
        'image/png',
      ).expect(201);

      fileIds.push(body.id);
      expect(body.metadata.width).toBe(40);
      expect(body.metadata.height).toBe(30);
      expect(body.metadata.dominant_color).toBe('#123456');
    });

    it('stores an svg without raster metadata', async () => {
      const { body } = await upload(
        'nodes',
        'image',
        Buffer.from(SVG),
        'vector.svg',
        'image/svg+xml',
      ).expect(201);

      fileIds.push(body.id);
      expect(body.metadata.width).toBeUndefined();

      const [row] = await db.query('SELECT full_path FROM file WHERE id = ?', [
        body.id,
      ]);
      const onDisk = await readFile(join(UPLOAD_ROOT, row.full_path), 'utf8');
      expect(onDisk).toBe(SVG);
    });

    describe('audio metadata', () => {
      const fixture = (name: string) =>
        readFile(join(__dirname, 'fixtures', name));

      it('records duration and the ID3 title and artist', async () => {
        const { body } = await upload(
          'nodes',
          'audio',
          await fixture('tagged.mp3'),
          'track.mp3',
          'audio/mpeg',
        ).expect(201);

        fileIds.push(body.id);
        // No `title`: clients then show "<artist> - <title>".
        expect(body.metadata).toEqual({
          duration: 3,
          id3title: 'Spec Title',
          id3artist: 'Spec Artist',
        });
      });

      it('falls back to the filename when there is no ID3 title', async () => {
        const { body } = await upload(
          'nodes',
          'audio',
          await fixture('untagged.mp3'),
          'no-tags.mp3',
          'audio/mpeg',
        ).expect(201);

        fileIds.push(body.id);
        expect(body.metadata).toEqual({
          duration: 2,
          id3title: 'no-tags.mp3',
          id3artist: '',
        });
      });

      it('truncates the duration to whole seconds', async () => {
        const { body } = await upload(
          'nodes',
          'audio',
          await fixture('fractional.mp3'),
          'fractional.mp3',
          'audio/mpeg',
        ).expect(201);

        fileIds.push(body.id);
        // 2.7 seconds long: a player counting down must not overshoot.
        expect(body.metadata.duration).toBe(2);
      });

      it('reads a file with junk before its first frame', async () => {
        // Content sniffing gives up on these; the declared type must decide.
        const { body } = await upload(
          'nodes',
          'audio',
          Buffer.concat([
            Buffer.alloc(64, 0x55),
            await fixture('untagged.mp3'),
          ]),
          'padded.mp3',
          'audio/mpeg',
        ).expect(201);

        fileIds.push(body.id);
        expect(body.metadata).toMatchObject({
          duration: 2,
          id3title: 'padded.mp3',
        });
      });

      it('stores a file with no audio as a zero-length track named after it', async () => {
        const { body } = await upload(
          'nodes',
          'audio',
          Buffer.from('not really an mp3'),
          'broken.mp3',
          'audio/mpeg',
        ).expect(201);

        fileIds.push(body.id);
        // Declared as mp3, it is scanned rather than rejected: no frames, no tags.
        expect(body.metadata).toEqual({
          duration: 0,
          id3title: 'broken.mp3',
          id3artist: '',
        });
      });
    });

    it('accepts an upload to every valid target', async () => {
      for (const target of ['nodes', 'comments', 'profiles', 'other']) {
        const { body } = await upload(
          target,
          'image',
          await png(),
          'pic.png',
          'image/png',
        ).expect(201);
        fileIds.push(body.id);
      }
    });

    describe('rejections', () => {
      it('400s an unknown target or type', async () => {
        await upload(
          'elsewhere',
          'image',
          await png(),
          'p.png',
          'image/png',
        ).expect(400);
        await upload(
          'nodes',
          'video',
          await png(),
          'p.png',
          'image/png',
        ).expect(400);
      });

      it('400s a mime that does not match the declared type', async () => {
        const { body } = await upload(
          'nodes',
          'audio',
          await png(),
          'p.png',
          'image/png',
        ).expect(400);

        expect(body.error).toBe('Unknown_File_Type');
      });

      it('400s an unsupported mime', async () => {
        const { body } = await upload(
          'nodes',
          'image',
          Buffer.from('nope'),
          'a.zip',
          'application/zip',
        ).expect(400);

        expect(body.error).toBe('Unknown_File_Type');
      });

      it('400s a request with no file', async () => {
        const { body } = await http()
          .post('/api/upload/nodes/image')
          .set(authHeader(userId))
          .expect(400);

        expect(body.error).toBe('Files_Required');
      });

      it('401s without a token', async () => {
        await http()
          .post('/api/upload/nodes/image')
          .attach('file', await png(), {
            filename: 'p.png',
            contentType: 'image/png',
          })
          .expect(401);
      });
    });
  });

  describe('documents', () => {
    const epub = async (cover?: Buffer, title = 'Document Spec') =>
      Buffer.from(
        zipSync({
          mimetype: strToU8('application/epub+zip'),
          'META-INF/container.xml': strToU8(
            '<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>',
          ),
          'content.opf': strToU8(
            `<package><metadata><dc:title xmlns:dc="dc">${title}</dc:title><dc:creator xmlns:dc="dc">Ann Author</dc:creator></metadata><manifest>${
              cover
                ? '<item id="c" href="cover.png" media-type="image/png" properties="cover-image"/>'
                : ''
            }</manifest></package>`,
          ),
          ...(cover ? { 'cover.png': new Uint8Array(cover) } : {}),
        }),
      );

    it('stores an epub with its title, author and a jpeg cover', async () => {
      const { body } = await upload(
        'comments',
        'document',
        await epub(await png(40, 60)),
        'spec.epub',
        'application/octet-stream',
      ).expect(201);

      fileIds.push(body.id);
      expect(body.type).toBe('document');
      expect(body.mime).toBe('application/epub+zip');
      expect(body.metadata).toMatchObject({
        document_format: 'epub',
        document_title: 'Document Spec',
        document_author: 'Ann Author',
        width: 40,
        height: 60,
      });
      // Re-encoded as JPEG, so the colour may drift by a step.
      expect(body.metadata.dominant_color).toMatch(/^#1[23]345[5-7]$/);
      expect(body.metadata.cover).toBe(
        `REMOTE_CURRENT://document-covers/${body.id}.jpg`,
      );

      const coverPath = join(UPLOAD_ROOT, 'document-covers', `${body.id}.jpg`);
      expect((await sharp(await readFile(coverPath)).metadata()).format).toBe(
        'jpeg',
      );

      // Served, and scaled, like any upload.
      await http()
        .get(`/api/static/document-covers/${body.id}.jpg`)
        .expect(200)
        .expect('Content-Type', /image\/jpeg/);
      await http()
        .get(`/api/static/cache/300/document-covers/${body.id}.jpg`)
        .expect(200);

      // Nothing is left beside the document itself.
      const directory = join(
        UPLOAD_ROOT,
        body.url.replace('REMOTE_CURRENT://', '').replace(/\/[^/]+$/, ''),
      );
      expect(
        (await readdir(directory)).filter((entry) => entry.endsWith('.jpg')),
      ).toEqual([]);
    });

    it('stores a document without a cover or a title of its own', async () => {
      const { body } = await upload(
        'comments',
        'document',
        Buffer.from('Just some text.\n'),
        'notes.txt',
        'text/plain',
      ).expect(201);

      fileIds.push(body.id);
      expect(body.mime).toBe('text/plain');
      expect(body.metadata).toEqual({
        document_format: 'txt',
        document_title: '',
        document_author: '',
      });
    });

    it('keeps a Cyrillic file name intact', async () => {
      const { body } = await upload(
        'comments',
        'document',
        Buffer.from('Текст.\n'),
        'Ключевский В.О._О нравственности.txt',
        'text/plain',
      ).expect(201);

      fileIds.push(body.id);
      const [row] = await db.query('SELECT orig_name FROM file WHERE id = ?', [
        body.id,
      ]);
      expect(row.orig_name).toBe('Ключевский В.О._О нравственности.txt');
      expect(decodeURIComponent(body.url)).toMatch(
        /\/Ключевский В\.О\._О нравственности-\d+\.txt$/,
      );
    });

    it('refuses a file whose contents do not match its format', async () => {
      const { body } = await upload(
        'comments',
        'document',
        await png(),
        'fake.epub',
        'application/epub+zip',
      ).expect(400);

      expect(body.error).toBe('Invalid_Document');
    });

    it('refuses an unsupported extension', async () => {
      const { body } = await upload(
        'comments',
        'document',
        Buffer.from('%PDF-1.7'),
        'document.pdf',
        'application/pdf',
      ).expect(400);

      expect(body.error).toBe('Unknown_File_Type');
    });

    it('writes nothing for a refused document', async () => {
      const name = `refused-${Date.now()}.epub`;

      await upload(
        'comments',
        'document',
        Buffer.from('PK\x03\x04 not a zip'),
        name,
        'application/epub+zip',
      ).expect(400);

      const [{ count }] = await db.query(
        `SELECT COUNT(*) AS count FROM file WHERE userId = ? AND orig_name = ?`,
        [userId, name],
      );
      const directory = join(
        UPLOAD_ROOT,
        generateUploadName(name, 'document').path,
      );
      const leftovers = (
        await readdir(directory).catch((): string[] => [])
      ).filter((entry) => entry.startsWith('refused-'));

      expect(Number(count)).toBe(0);
      expect(leftovers).toEqual([]);
    });

    it('drops characters the columns cannot store, instead of failing', async () => {
      const { body } = await upload(
        'comments',
        'document',
        await epub(undefined, '📚 Emoji 📚 Title'),
        '📚 shelf.epub',
        'application/epub+zip',
      ).expect(201);

      fileIds.push(body.id);
      expect(body.metadata.document_title).toBe('Emoji  Title');
      expect(decodeURIComponent(body.url)).toMatch(/\/ shelf-\d+\.epub$/);
    });

    it('caps a title read from the document', async () => {
      const { body } = await upload(
        'comments',
        'document',
        await epub(undefined, 'т'.repeat(1000)),
        'long.epub',
        'application/epub+zip',
      ).expect(201);

      fileIds.push(body.id);
      expect(body.metadata.document_title).toBe('т'.repeat(255));
    });
  });

  /**
   * iPhone photos. The image library reads their header but cannot decode
   * the pixels, so they need their own decoder.
   */
  describe('heic', () => {
    let heicPath: string;
    let heicMetadata: Record<string, unknown>;

    beforeAll(async () => {
      const { body } = await upload(
        'nodes',
        'image',
        await readFile(join(__dirname, 'fixtures', 'sample.heic')),
        'photo.heic',
        'image/heic',
      ).expect(201);

      fileIds.push(body.id);
      heicMetadata = body.metadata;
      const [row] = await db.query('SELECT full_path FROM file WHERE id = ?', [
        body.id,
      ]);
      heicPath = row.full_path;
    });

    it('records dimensions and a dominant colour on upload', () => {
      expect(heicMetadata).toMatchObject({ width: 120, height: 60 });
      expect(heicMetadata.dominant_color).toMatch(/^#[0-9A-F]{6}$/);
    });

    it('serves every preset as a JPEG browsers can show', async () => {
      const response = await http()
        .get(`/api/static/cache/avatar/${heicPath}`)
        .expect(200);

      expect(response.headers['content-type']).toBe('image/jpeg');
      const meta = await sharp(response.body).metadata();
      expect(meta).toMatchObject({ format: 'jpeg', width: 72, height: 72 });
    });

    it('serves the cached JPEG as a JPEG too', async () => {
      await http().get(`/api/static/cache/cover/${heicPath}`).expect(200);

      const second = await http()
        .get(`/api/static/cache/cover/${heicPath}`)
        .expect(200);

      expect(second.headers['content-type']).toBe('image/jpeg');
    });
  });

  describe('GET /static/*', () => {
    let fullPath: string;

    beforeAll(async () => {
      const { body } = await upload(
        'nodes',
        'image',
        await png(200, 100),
        'static.png',
        'image/png',
      ).expect(201);

      fileIds.push(body.id);
      const [row] = await db.query('SELECT full_path FROM file WHERE id = ?', [
        body.id,
      ]);
      fullPath = row.full_path;
    });

    it('serves an uploaded file', async () => {
      const response = await http().get(`/api/static/${fullPath}`).expect(200);

      expect(response.headers['cache-control']).toContain('max-age=');
      expect(response.body.length).toBeGreaterThan(0);
    });

    /**
     * Uploads are served from the site's own origin and SVG is an allowed type,
     * so a stored file must never get a scripting context of its own.
     */
    it('serves every file sandboxed and without content sniffing', async () => {
      const response = await http().get(`/api/static/${fullPath}`).expect(200);

      expect(response.headers['content-security-policy']).toContain('sandbox');
      expect(response.headers['content-security-policy']).toContain(
        "default-src 'none'",
      );
      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });

    it('sandboxes a scaled variant too', async () => {
      const response = await http()
        .get(`/api/static/cache/300/${fullPath}`)
        .expect(200);

      expect(response.headers['content-security-policy']).toContain('sandbox');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });

    it('404s a file that does not exist', async () => {
      await http().get('/api/static/uploads/nope/missing.png').expect(404);
    });

    /** Traversal must not escape the uploads root. */
    it('404s a traversal attempt', async () => {
      await http().get('/api/static/../../etc/passwd').expect(404);
    });

    /** Covers are downloaded on first request, then served from disk. */
    describe('youtube covers', () => {
      let fetchMock: jest.SpyInstance;

      const cover = () =>
        sharp({
          create: {
            width: 320,
            height: 180,
            channels: 3,
            background: { r: 0, g: 0, b: 0 },
          },
        })
          .jpeg()
          .toBuffer();

      beforeEach(async () => {
        // `.env.local` may set these; the mock only sees a direct fetch.
        process.env.YOUTUBE_PROXY_URL = '';
        delete process.env.CACHE_YOUTUBE_THUMBS;

        const body = await cover();
        fetchMock = jest.spyOn(global, 'fetch').mockImplementation(
          async () =>
            new Response(body, {
              status: 200,
              headers: { 'content-type': 'image/jpeg' },
            }),
        );
      });

      afterEach(() => fetchMock.mockRestore());

      it('downloads a missing cover once and keeps it', async () => {
        const first = await http()
          .get('/api/static/youtube/aaaaaaaaaaa.jpg')
          .expect(200);

        expect(first.headers['content-type']).toBe('image/jpeg');
        expect(fetchMock).toHaveBeenCalledTimes(1);
        await stat(join(UPLOAD_ROOT, 'youtube', 'aaaaaaaaaaa.jpg'));

        await http().get('/api/static/youtube/aaaaaaaaaaa.jpg').expect(200);
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it('scales a cover through the preset cache', async () => {
        const response = await http()
          .get('/api/static/cache/300/youtube/bbbbbbbbbbb.jpg')
          .expect(200);

        expect((await sharp(response.body).metadata()).width).toBe(300);
      });

      describe('with the cache off', () => {
        beforeEach(() => {
          process.env.CACHE_YOUTUBE_THUMBS = 'false';
        });

        afterEach(() => {
          delete process.env.CACHE_YOUTUBE_THUMBS;
        });

        it('redirects a cover to YouTube instead of storing it', async () => {
          const response = await http()
            .get('/api/static/youtube/ddddddddddd.jpg')
            .expect(302);

          expect(response.headers.location).toBe(
            'https://i.ytimg.com/vi/ddddddddddd/hqdefault.jpg',
          );
          expect(fetchMock).not.toHaveBeenCalled();
        });

        it('redirects a scaled cover too', async () => {
          await http()
            .get('/api/static/cache/300/youtube/ddddddddddd.jpg')
            .expect(302);
        });
      });

      it('serves the fallback image when no copy can be made', async () => {
        fetchMock.mockImplementation(
          async () => new Response('', { status: 404 }),
        );

        const response = await http()
          .get('/api/static/youtube/ccccccccccc.jpg')
          .expect(200);

        expect(response.headers['content-type']).toBe('image/png');
        expect(response.headers['cache-control']).toBe('public, max-age=60');
        expect((await sharp(response.body).metadata()).hasAlpha).toBe(true);
      });

      it('serves the fallback for a scaled cover too', async () => {
        fetchMock.mockImplementation(
          async () => new Response('', { status: 404 }),
        );

        const response = await http()
          .get('/api/static/cache/600/youtube/eeeeeeeeeee.jpg')
          .expect(200);

        expect(response.headers['content-type']).toBe('image/png');
      });

      it('never fetches for a path that is not a cover', async () => {
        await http().get('/api/static/youtube/short.jpg').expect(404);
        expect(fetchMock).not.toHaveBeenCalled();
      });
    });

    /**
     * A camera photo carries its rotation in EXIF. Scaling drops that tag, so
     * unless the variant is physically rotated it comes out sideways while the
     * untouched original still looks right.
     */
    describe('exif orientation', () => {
      let rotatedPath: string;

      beforeAll(async () => {
        const { body } = await upload(
          'nodes',
          'image',
          await rotatedJpeg(),
          'turned.jpg',
          'image/jpeg',
        ).expect(201);

        fileIds.push(body.id);
        const [row] = await db.query(
          'SELECT full_path FROM file WHERE id = ?',
          [body.id],
        );
        rotatedPath = row.full_path;
      });

      it('stores the displayed dimensions, not the stored ones', async () => {
        const [row] = await db.query(
          'SELECT metadata FROM file WHERE full_path = ?',
          [rotatedPath],
        );
        const metadata = JSON.parse(row.metadata);

        // Stored 120x60; displayed 60x120 once the orientation is applied.
        expect(metadata.width).toBe(60);
        expect(metadata.height).toBe(120);
      });

      it('rotates a scaled variant rather than leaving it sideways', async () => {
        const response = await http()
          .get(`/api/static/cache/300/${rotatedPath}`)
          .expect(200);

        const meta = await sharp(response.body).metadata();

        // Portrait, and never enlarged past the 120px source height.
        expect(meta.height).toBeGreaterThan(meta.width!);
        expect(meta.width).toBe(60);
        expect(meta.height).toBe(120);
      });

      it('rotates a cropped variant too', async () => {
        const response = await http()
          .get(`/api/static/cache/avatar/${rotatedPath}`)
          .expect(200);

        const meta = await sharp(response.body).metadata();
        expect(meta.width).toBe(72);
        expect(meta.height).toBe(72);
      });
    });

    describe('preset scaling', () => {
      it('generates a width-only variant preserving aspect ratio', async () => {
        const response = await http()
          .get(`/api/static/cache/300/${fullPath}`)
          .expect(200);

        const meta = await sharp(response.body).metadata();
        // 200x100 source, so a 300-wide preset must not enlarge it.
        expect(meta.width).toBe(200);
        expect(meta.height).toBe(100);
      });

      it('crops to the exact box for a crop preset', async () => {
        const response = await http()
          .get(`/api/static/cache/avatar/${fullPath}`)
          .expect(200);

        const meta = await sharp(response.body).metadata();
        expect(meta.width).toBe(72);
        expect(meta.height).toBe(72);
      });

      it('writes the variant to cache/<preset>/<src>', async () => {
        await http().get(`/api/static/cache/cover/${fullPath}`).expect(200);

        const cached = join(UPLOAD_ROOT, 'cache', 'cover', fullPath);
        expect((await stat(cached)).isFile()).toBe(true);
      });

      it('serves the cached variant on a second request', async () => {
        const first = await http()
          .get(`/api/static/cache/flow_square/${fullPath}`)
          .expect(200);
        const second = await http()
          .get(`/api/static/cache/flow_square/${fullPath}`)
          .expect(200);

        expect(second.body.equals(first.body)).toBe(true);
        expect(second.headers['cache-control']).toContain('immutable');
      });

      it('supports every documented preset', async () => {
        for (const preset of [
          '1600',
          '1200',
          '900',
          '600',
          '300',
          'avatar',
          'cover',
          'small_hero',
          'smallhero',
          'flow_square',
          'flow_vertical',
          'flow_horizontal',
        ]) {
          await http()
            .get(`/api/static/cache/${preset}/${fullPath}`)
            .expect(200);
        }
      });

      it('404s an unknown preset', async () => {
        await http().get(`/api/static/cache/enormous/${fullPath}`).expect(404);
      });

      it('404s when the source does not exist', async () => {
        await http()
          .get('/api/static/cache/avatar/uploads/missing.png')
          .expect(404);
      });

      it('passes an svg through unscaled', async () => {
        const uploaded = await upload(
          'nodes',
          'image',
          Buffer.from(SVG),
          'vector.svg',
          'image/svg+xml',
        ).expect(201);
        fileIds.push(uploaded.body.id);

        const [row] = await db.query(
          'SELECT full_path FROM file WHERE id = ?',
          [uploaded.body.id],
        );

        const response = await http()
          .get(`/api/static/cache/avatar/${row.full_path}`)
          .expect(200);

        expect(response.body.toString()).toBe(SVG);
      });
    });
  });
});
