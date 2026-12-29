import type { FileType } from '@vault/common/constants';
import type { FileMetadata } from '@vault/common/types';
import type { Repository } from 'typeorm';

import type { File } from '../../entities/file.entity';

import type { FileActor } from './file-access';
import { applyFileEdits } from './file-edits';

const owner = { id: 1, role: 'user' } as FileActor;

const makeFile = (type: FileType, metadata: FileMetadata = {}) =>
  ({ id: 10, type, userId: owner.id, metadata }) as File;

describe('applyFileEdits', () => {
  const update = jest.fn();
  const files = { update } as unknown as Repository<File>;

  const edit = (file: File, metadata: Record<string, unknown>) =>
    applyFileEdits(files, [{ id: file.id, metadata }], [file], owner, [
      file.id,
    ]);

  beforeEach(() => update.mockReset());

  it("saves an image's description and keeps the rest of its metadata", async () => {
    await edit(makeFile('image', { width: 100 }), {
      description: ' A cat ',
      width: 1,
    });

    expect(update).toHaveBeenCalledWith(10, {
      metadata: { width: 100, description: 'A cat' },
    });
  });

  it('cuts a description to 64 characters', async () => {
    await edit(makeFile('image'), { description: 'a'.repeat(65) });

    expect(update).toHaveBeenCalledWith(10, {
      metadata: { description: 'a'.repeat(64) },
    });
  });

  it('writes nothing when the description is the same or not a text', async () => {
    const file = makeFile('image', { description: 'A cat' });

    await edit(file, { description: 'A cat' });
    await edit(file, { description: 5 });

    expect(update).not.toHaveBeenCalled();
  });

  it('takes a description for images only', async () => {
    await edit(makeFile('audio'), { description: 'A cat' });

    expect(update).not.toHaveBeenCalled();
  });
});
