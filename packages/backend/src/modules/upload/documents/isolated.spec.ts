import { InvalidDocumentError } from './errors';
import { parseDocumentIsolated } from './isolated';

const FB2 = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook><description><title-info>
  <author><first-name>A</first-name><last-name>B</last-name></author>
  <book-title>Isolated</book-title>
</title-info></description></FictionBook>`;

describe('parseDocumentIsolated', () => {
  jest.setTimeout(30_000);

  it('parses in a worker and returns the same result', async () => {
    await expect(
      parseDocumentIsolated(Buffer.from(FB2), 'fb2'),
    ).resolves.toEqual({
      format: 'fb2',
      title: 'Isolated',
      author: 'A B',
      description: '',
      year: '',
      language: '',
      genres: [],
      cover: undefined,
    });
  });

  it('reports an invalid document as invalid', async () => {
    await expect(
      parseDocumentIsolated(Buffer.from('<html/>'), 'fb2'),
    ).rejects.toBeInstanceOf(InvalidDocumentError);
  });

  it('gives up on a parse that runs out of time', async () => {
    await expect(
      parseDocumentIsolated(Buffer.from(FB2), 'fb2', {
        timeoutMs: 1,
        maxHeapMb: 256,
      }),
    ).rejects.toThrow('took too long');
  });
});
