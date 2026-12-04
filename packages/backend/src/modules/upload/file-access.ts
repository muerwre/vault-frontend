import { ROLES } from '@vault/common/constants';

import type { File } from '../../entities/file.entity';
import type { User } from '../../entities/user.entity';

export type FileActor = Pick<User, 'id' | 'role'>;

/**
 * Whether `actor` may attach a file to a node or comment and edit its
 * metadata: an admin may use any file; anyone else only their own uploads and
 * files that what they are editing already holds (`held`). Without this,
 * attaching another user's file by id would take it over.
 */
export const canUseFile = (
  file: Pick<File, 'id' | 'userId'>,
  actor: FileActor,
  held: readonly number[],
): boolean =>
  actor.role === ROLES.ADMIN ||
  file.userId === actor.id ||
  held.includes(file.id);
