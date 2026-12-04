import { zipSync } from 'fflate';
import iconv from 'iconv-lite';

import { MAX_FB2_BYTES } from './fb2';
import { readZipEntry } from './zip';

import { InvalidDocumentError, parseDocument } from '.';

const COVER = Buffer.from('not really a jpeg, but bytes are bytes');

const bytes = (text: string): Uint8Array => Buffer.from(text, 'utf8');

const fb2 = ({
  title = 'Пикник на обочине',
  cover = true,
  encoding = 'utf-8',
  details = '',
}: {
  title?: string;
  cover?: boolean;
  encoding?: string;
  details?: string;
} = {}): string => `<?xml version="1.0" encoding="${encoding}"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <author><first-name>Аркадий</first-name><last-name>Стругацкий</last-name></author>
      <author><first-name>Борис</first-name><last-name>Стругацкий</last-name></author>
      <book-title>${title}</book-title>
      ${details}
      ${cover ? '<coverpage><image l:href="#cover.jpg"/></coverpage>' : ''}
    </title-info>
  </description>
  <body><section><p>Текст</p></section></body>
  <binary id="cover.jpg" content-type="image/jpeg">
    ${COVER.toString('base64').replace(/(.{8})/g, '$1\n    ')}
  </binary>
</FictionBook>`;

const zip = (files: Record<string, string | Uint8Array>): Buffer =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, body]) => [
          name,
          typeof body === 'string' ? bytes(body) : body,
        ]),
      ),
    ),
  );

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

const opf = (manifest: string, meta = ''): string => `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>1984</dc:title>
    <dc:creator>George Orwell</dc:creator>
    ${meta}
  </metadata>
  <manifest>${manifest}</manifest>
</package>`;

const epub = (
  manifest = '<item id="c" href="images/my%20cover.jpg" media-type="image/jpeg" properties="cover-image"/>',
  meta = '',
  extra: Record<string, string | Uint8Array> = {},
): Buffer =>
  zip({
    mimetype: 'application/epub+zip',
    'META-INF/container.xml': CONTAINER,
    'OEBPS/content.opf': opf(manifest, meta),
    'OEBPS/images/my cover.jpg': COVER,
    ...extra,
  });

const rejects = (
  contents: Buffer,
  format: Parameters<typeof parseDocument>[1],
) =>
  expect(() => parseDocument(contents, format)).toThrow(InvalidDocumentError);

describe('parseDocument', () => {
  describe('fb2', () => {
    it('reads title, authors and the cover binary', () => {
      const parsed = parseDocument(Buffer.from(fb2()), 'fb2');

      expect(parsed).toMatchObject({
        format: 'fb2',
        title: 'Пикник на обочине',
        author: 'Аркадий Стругацкий, Борис Стругацкий',
        cover: COVER,
      });
    });

    it('reads annotation, year, language and named genres', () => {
      const parsed = parseDocument(
        Buffer.from(
          fb2({
            details: `<genre>sf_social</genre><genre>made_up_code</genre><genre>sf_social</genre>
      <annotation><p>Зона, <emphasis>сталкеры</emphasis>.</p><p>Второй <strong>абзац</strong>.</p></annotation>
      <date value="1972-01-01">1972</date>
      <lang>RU</lang>`,
          }),
        ),
        'fb2',
      );

      expect(parsed).toMatchObject({
        genres: ['Социальная фантастика', 'made up code'],
        year: '1972',
        language: 'ru',
      });
      expect(parsed.description).toBe('Зона, сталкеры.\n\nВторой абзац.');
    });

    it('leaves absent details empty', () => {
      expect(parseDocument(Buffer.from(fb2()), 'fb2')).toMatchObject({
        description: '',
        year: '',
        language: '',
        genres: [],
      });
    });

    it('decodes the encoding the declaration names', () => {
      const contents = iconv.encode(
        fb2({ encoding: 'windows-1251' }),
        'win1251',
      );

      expect(parseDocument(contents, 'fb2').title).toBe('Пикник на обочине');
    });

    it('keeps a numeric title a string', () => {
      expect(
        parseDocument(Buffer.from(fb2({ title: '1984' })), 'fb2').title,
      ).toBe('1984');
    });

    it('has no cover when the title page names none', () => {
      expect(
        parseDocument(Buffer.from(fb2({ cover: false })), 'fb2').cover,
      ).toBeUndefined();
    });

    it('refuses malformed xml', () => {
      rejects(Buffer.from(fb2().replace('</description>', '')), 'fb2');
    });

    it('refuses xml that is not a FictionBook', () => {
      rejects(Buffer.from('<?xml version="1.0"?><html><body/></html>'), 'fb2');
    });

    it('refuses a document type declaration', () => {
      rejects(
        Buffer.from(
          '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]>' +
            fb2().replace(/^<\?xml[^>]*>/, ''),
        ),
        'fb2',
      );
    });

    it('refuses an unknown encoding', () => {
      rejects(Buffer.from(fb2({ encoding: 'klingon' })), 'fb2');
    });
  });

  describe('limits', () => {
    it('refuses a FictionBook over the size cap', () => {
      rejects(Buffer.alloc(MAX_FB2_BYTES + 1, 0x20), 'fb2');
    });

    it('refuses to unpack an entry declared over the cap', () => {
      const archive = zip({ 'big.bin': new Uint8Array(1024) });

      expect(() => readZipEntry(archive, 'big.bin', 512)).toThrow(
        InvalidDocumentError,
      );
    });

    it('cuts an entry that lies about its size to the declared length', () => {
      const archive = zip({ 'a.txt': 'x'.repeat(4096) });
      // Local and central headers both carry the uncompressed size; shrink both.
      const lied = Buffer.from(archive);
      const declared = Buffer.alloc(4);
      declared.writeUInt32LE(16);
      lied.set(declared, 22);
      lied.set(
        declared,
        lied.lastIndexOf(Buffer.from('PK\x01\x02', 'latin1')) + 24,
      );

      expect(readZipEntry(lied, 'a.txt').length).toBe(16);
    });

    it('decodes UTF-16 XML by its byte-order mark', () => {
      const xml = fb2().replace('encoding="utf-8"', 'encoding="utf-16"');
      const contents = Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        iconv.encode(xml, 'utf-16le'),
      ]);

      expect(parseDocument(contents, 'fb2').title).toBe('Пикник на обочине');
    });
  });

  describe('fb2.zip', () => {
    it('reads the single document inside', () => {
      const parsed = parseDocument(
        zip({ '__MACOSX/._document.fb2': 'junk', 'document.fb2': fb2() }),
        'fb2.zip',
      );

      expect(parsed.format).toBe('fb2.zip');
      expect(parsed.title).toBe('Пикник на обочине');
    });

    it('refuses an archive without a document', () => {
      rejects(zip({ 'readme.txt': 'hello' }), 'fb2.zip');
    });

    it('refuses an archive with several documents', () => {
      rejects(zip({ 'a.fb2': fb2(), 'b.fb2': fb2() }), 'fb2.zip');
    });

    it('refuses something that is not a zip', () => {
      rejects(Buffer.from(fb2()), 'fb2.zip');
    });
  });

  describe('epub', () => {
    it('reads title, author and the cover-image item', () => {
      expect(parseDocument(epub(), 'epub')).toMatchObject({
        format: 'epub',
        title: '1984',
        author: 'George Orwell',
        cover: COVER,
      });
    });

    it('finds the cover through the EPUB 2 meta', () => {
      const parsed = parseDocument(
        epub(
          '<item id="img1" href="images/my cover.jpg" media-type="image/jpeg"/>',
          '<meta name="cover" content="img1"/>',
        ),
        'epub',
      );

      expect(parsed.cover).toEqual(COVER);
    });

    it('falls back to an image named like a cover', () => {
      const parsed = parseDocument(
        epub(
          '<item id="x" href="images/my cover.jpg" media-type="image/jpeg"/>',
        ),
        'epub',
      );

      expect(parsed.cover).toEqual(COVER);
    });

    it('has no cover when the item points nowhere', () => {
      const parsed = parseDocument(
        epub(
          '<item id="c" href="missing.jpg" media-type="image/jpeg" properties="cover-image"/>',
        ),
        'epub',
      );

      expect(parsed.cover).toBeUndefined();
    });

    it('accepts an empty manifest, as a book without a cover', () => {
      expect(parseDocument(epub(''), 'epub')).toMatchObject({
        format: 'epub',
        title: '1984',
        author: 'George Orwell',
        cover: undefined,
      });
    });

    it('reads description, year, language and subjects', () => {
      const parsed = parseDocument(
        epub(
          undefined,
          `<dc:description>&lt;p&gt;A &lt;b&gt;dystopian&lt;/b&gt; novel.&lt;/p&gt;&lt;p&gt;Big Brother.&lt;/p&gt;</dc:description>
    <dc:date opf:event="publication">1949-06-08</dc:date>
    <dc:language>en-GB</dc:language>
    <dc:subject>Fiction</dc:subject>
    <dc:subject>Dystopias</dc:subject>
    <dc:subject>fiction</dc:subject>`,
        ),
        'epub',
      );

      expect(parsed).toMatchObject({
        description: 'A dystopian novel.\n\nBig Brother.',
        year: '1949',
        language: 'en',
        genres: ['Fiction', 'Dystopias'],
      });
    });

    it('refuses a zip that is not an epub', () => {
      rejects(zip({ 'a.txt': 'hello' }), 'epub');
    });

    it('refuses a wrong mimetype', () => {
      rejects(epub(undefined, '', { mimetype: 'application/zip' }), 'epub');
    });

    it('refuses a package document without metadata', () => {
      rejects(
        zip({
          'META-INF/container.xml': CONTAINER,
          'OEBPS/content.opf': '<package><manifest/></package>',
        }),
        'epub',
      );
    });

    it('refuses a container pointing at a missing package', () => {
      rejects(zip({ 'META-INF/container.xml': CONTAINER }), 'epub');
    });

    it('refuses garbage', () => {
      rejects(Buffer.from('PK\x03\x04 definitely not a zip'), 'epub');
    });
  });

  describe('txt', () => {
    it('accepts text in any single-byte encoding', () => {
      expect(
        parseDocument(iconv.encode('Привет, мир', 'win1251'), 'txt'),
      ).toEqual({
        format: 'txt',
        title: '',
        author: '',
      });
    });

    it('accepts UTF-16 with a byte-order mark', () => {
      const contents = Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        iconv.encode('Привет', 'utf-16le'),
      ]);

      expect(parseDocument(contents, 'txt').format).toBe('txt');
    });

    it('refuses binary data', () => {
      rejects(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]), 'txt');
    });

    it('refuses an empty file', () => {
      rejects(Buffer.from(' \n\t '), 'txt');
    });
  });
});
