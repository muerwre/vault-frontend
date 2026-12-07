import { useCallback } from 'react';

import { useAuth } from '~/hooks/auth/useAuth';
import { usePreferences } from '~/hooks/auth/usePreferences';

/** Superpowers: unfinished features shown early, as the user's own preference. */
export const useSuperPowers = () => {
  const { isTester } = useAuth();
  const { setPreferences } = usePreferences();

  const setIsTester = useCallback(
    (superpowers: boolean) => setPreferences({ superpowers }),
    [setPreferences],
  );

  return { isTester, setIsTester };
};
