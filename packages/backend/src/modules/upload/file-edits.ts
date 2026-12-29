import {
  FILE_TYPES,
  type FileType,
  MAX_IMAGE_DESCRIPTION_LENGTH,
} from '@vault/common/constants';
import type { FileMetadata } from '@vault/common/types';
import { In, type Repository } from 'typeorm';

import type { File } from '../../entities/file.entity';

import { canUseFile, type FileActor } from './file-access';
import { toStoredText, toUtf8mb3 } from './utf8mb3';

/** The part of a client-sent file object that may change a stored file. */
export interface IncomingFile {
  id?: number;
  metadata?: Record<string, unknown> | null;
}

interface EditableField {
  key: keyof FileMetadata;
  /** Longer values are trimmed and cut to this many characters. */
  maxLength?: number;
}

/**
 * Metadata a user may edit, per file type. Nothing else in a client-supplied
 * file object is trusted.
 */
const EDITABLE_FIELDS: Partial<Record<FileType, EditableField[]>> = {
  // The track title a user types; clients show it in place of the tags.
  [FILE_TYPES.AUDIO]: [{ key: 'title' }],
  // Either may be emptied; clients then fall back to the file name.
  [FILE_TYPES.DOCUMENT]: [
    { key: 'document_title', maxLength: 255 },
    { key: 'document_author', maxLength: 255 },
  ],
  [FILE_TYPES.IMAGE]: [
    { key: 'description', maxLength: MAX_IMAGE_DESCRIPTION_LENGTH },
  ],
};

/** The fields of `sent` that change `file`, or null when none do. */
const editsOf = (
  file: File,
  sent: IncomingFile['metadata'],
): Partial<FileMetadata> | null => {
  const edits: Record<string, string> = {};

  for (const { key, maxLength } of EDITABLE_FIELDS[file.type] ?? []) {
    const raw = sent?.[key];

    if (typeof raw !== 'string') {
      continue;
    }

    const value = maxLength ? toStoredText(raw, maxLength) : toUtf8mb3(raw);

    if (value === file.metadata?.[key]) {
      continue;
    }

    edits[key] = value;
  }

  return Object.keys(edits).length > 0 ? edits : null;
};

/**
 * When a node or comment is saved, persists the user-editable metadata of its
 * files (a track title, a document's title and author, an image's description)
 * where `actor` may use the file; `held` are ids they may edit without owning.
 */
export const applyFileEdits = async (
  files: Repository<File>,
  incoming: IncomingFile[] | undefined,
  attached: File[],
  actor: FileActor,
  held: readonly number[],
): Promise<void> => {
  const byId = new Map(attached.map((file) => [file.id, file]));

  for (const sent of incoming ?? []) {
    const id = Number(sent?.id ?? 0);
    const file = byId.get(id);
    const edits = file ? editsOf(file, sent?.metadata) : null;

    if (!file || !canUseFile(file, actor, held) || !edits) {
      continue;
    }

    const metadata = { ...(file.metadata ?? {}), ...edits } as FileMetadata;

    await files.update(id, { metadata });
    file.metadata = metadata;
  }
};

/** Points files at what now holds them; ids in `released` are let go. */
export const setFilesTarget = async (
  files: Repository<File>,
  claimed: number[],
  target: string,
  released: number[] = [],
): Promise<void> => {
  const lost = released.filter((id) => !claimed.includes(id));

  if (claimed.length > 0) {
    await files.update({ id: In(claimed) }, { target: target as never });
  }

  if (lost.length > 0) {
    await files.update({ id: In(lost) }, { target: null as never });
  }
};
