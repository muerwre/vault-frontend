import { useEffect } from 'react';

import { Theme } from '~/constants/themes';
import { usePreferences } from '~/hooks/auth/usePreferences';
import { useTheme } from '~/utils/providers/ThemeProvider';

/**
 * Applies the theme a logged-in user picked, wherever they log in. Until they
 * pick one, the device keeps its own.
 */
export const useThemePreferenceSync = () => {
  const { preferences } = usePreferences();
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (preferences.theme && preferences.theme !== theme) {
      setTheme(preferences.theme as Theme);
    }
    // Follows the account only; a local switch saves to it as well.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferences.theme]);
};
