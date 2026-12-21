import { redactMemberFiles } from './guest-files';

const stored = {
  created_at: '2026-12-21T08:40:03.000Z',
  updated_at: '2026-12-21T08:40:03.000Z',
  deleted_at: null as string | null,
  size: 2267713,
};

const audio = (id: number) => ({
  ...stored,
  id,
  name: `s${id}-1797842403.mp3`,
  type: 'audio',
  url: `/static/uploads/2026/12/audio/s${id}-1797842403.mp3`,
  path: 'uploads/2026/12/audio',
  mime: 'audio/mpeg',
  metadata: { title: `t${id}` },
});

const book = {
  ...stored,
  id: 7,
  name: 'b-1797842403.epub',
  type: 'document',
  url: '/static/uploads/2026/12/document/b-1797842403.epub',
  path: 'uploads/2026/12/document',
  mime: 'application/epub+zip',
  metadata: {
    document_format: 'epub',
    document_title: 'Book',
    cover: '/static/cover.jpg',
  },
};

const image = {
  id: 9,
  type: 'image',
  url: '/static/p.jpg',
  mime: 'image/jpeg',
};

describe('redactMemberFiles', () => {
  it('cuts audio files down to id, type and metadata wherever they sit', () => {
    const body = {
      node: {
        files: [audio(1), image],
        blocks: [{ type: 'audio', files: [audio(2)] }],
      },
      after: [{ id: 5, type: 'audio', songs: [audio(3)] }],
    };

    const redacted = redactMemberFiles(body);

    expect(redacted.node.files[0]).toEqual({
      id: 1,
      type: 'audio',
      metadata: { title: 't1' },
    });
    expect(redacted.node.files[1]).toBe(image);
    expect(redacted.node.blocks[0].files[0]).toEqual({
      id: 2,
      type: 'audio',
      metadata: { title: 't2' },
    });
    expect(redacted.after[0].songs[0]).not.toHaveProperty('url');
  });

  it('cuts documents down to id, type and metadata, keeping their cover', () => {
    const redacted = redactMemberFiles({ comment: { book, image } });

    expect(redacted.comment.book).toEqual({
      id: 7,
      type: 'document',
      metadata: book.metadata,
    });
    expect(redacted.comment.image).toBe(image);
    expect(book.name).toBe('b-1797842403.epub');
  });

  it('leaves other files, and things that only look typed, alone', () => {
    const body = {
      files: [image],
      // a block or a node of type audio is not a file: no url, no mime
      block: { type: 'audio', files: [] as unknown[] },
      node: { id: 5, type: 'audio', title: 'x' },
    };

    expect(redactMemberFiles(body)).toBe(body);
  });

  it('copies instead of changing what it was given', () => {
    const file = audio(1);
    const body = { files: [file] };

    const redacted = redactMemberFiles(body);

    expect(redacted).not.toBe(body);
    expect(file.url).toBe('/static/uploads/2026/12/audio/s1-1797842403.mp3');
    expect(body.files[0]).toBe(file);
  });

  it('passes through values that are not plain data', () => {
    const date = new Date();

    expect(redactMemberFiles(date)).toBe(date);
    expect(redactMemberFiles(null)).toBeNull();
    expect(redactMemberFiles('x')).toBe('x');
  });
});
