import { useCallback, useRef } from 'react';

import {
  resolveUserPreferences,
  type UserPreferences,
} from '@vault/common/constants';

import { apiUpdatePreferences } from '~/api/auth';
import { useUser } from '~/hooks/auth/useUser';
import { useAuthStore } from '~/store/auth/useAuthStore';

/**
 * Saves go out one at a time, across every copy of the hook, so the server
 * stores them in the order they were made and each answer is newer than the
 * last.
 */
let line: Promise<unknown> = Promise.resolve();

/** Changes made but not yet answered, oldest first. */
const pending: Partial<UserPreferences>[] = [];

const merged = (): Partial<UserPreferences> => Object.assign({}, ...pending);

/**
 * The logged-in user's preferences, defaults filled in, and a way to change
 * some of them; a guest has the defaults and changes nothing.
 */
export const usePreferences = () => {
  const auth = useAuthStore();
  const { user, update } = useUser();
  const preferences = resolveUserPreferences(
    auth.isUser ? user.preferences : undefined,
  );

  // The latest seen, for changes started before a render caught up.
  const latest = useRef(preferences);
  latest.current = preferences;

  /** Into both places the user is read from: the store and the fetched copy. */
  const apply = useCallback(
    (next: UserPreferences) => {
      latest.current = next;
      auth.setUser({ preferences: next });
      void update({ preferences: next }, false);
    },
    [auth, update],
  );

  const setPreferences = useCallback(
    (patch: Partial<UserPreferences>): Promise<void> => {
      if (!auth.isUser) {
        return Promise.resolve();
      }

      const before = latest.current;

      pending.push(patch);
      // Shown at once; answers then settle what was stored.
      apply({ ...before, ...merged() });

      const done = line.then(async () => {
        try {
          const { user: saved } = await apiUpdatePreferences(patch);

          pending.splice(pending.indexOf(patch), 1);
          // The stored state, with changes still on their way shown over it.
          apply({ ...resolveUserPreferences(saved.preferences), ...merged() });
        } catch (error) {
          pending.splice(pending.indexOf(patch), 1);

          const undone = Object.fromEntries(
            Object.keys(patch).map((key) => [
              key,
              before[key as keyof UserPreferences],
            ]),
          );

          apply({ ...latest.current, ...undone, ...merged() });
          throw error;
        }
      });

      line = done.catch((): void => undefined);

      return done;
    },
    [auth.isUser, apply],
  );

  return { preferences, setPreferences };
};
