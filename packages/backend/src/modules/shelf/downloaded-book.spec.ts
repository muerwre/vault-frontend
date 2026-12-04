import { zipSync } from 'fflate';

import { asDocument } from './downloaded-book';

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
