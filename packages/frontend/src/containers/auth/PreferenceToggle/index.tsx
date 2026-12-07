import { FC, useCallback, useState } from 'react';

import type { UserPreferences } from '@vault/common/constants';
import { observer } from 'mobx-react-lite';

import { useAuth } from '~/hooks/auth/useAuth';
import { usePreferences } from '~/hooks/auth/usePreferences';
import { showErrorToast } from '~/utils/errors/showToast';

import { PreferenceSwitch } from './components/PreferenceSwitch';

/** The preferences that are on or off. */
export type SwitchPreference = {
  [K in keyof UserPreferences]: UserPreferences[K] extends boolean ? K : never;
}[keyof UserPreferences];

interface Props {
  preference: SwitchPreference;
  title: string;
  /** Under the title while on; none when absent. */
  subtitleOn?: string;
  /** Under the title while off; the "on" one when absent. */
  subtitleOff?: string;
}

/** A switch for one on/off preference, saved to the user's account. */
const PreferenceToggle: FC<Props> = observer(
  ({ preference, title, subtitleOn, subtitleOff }) => {
    const { isUser } = useAuth();
    const { preferences, setPreferences } = usePreferences();
    const [isSaving, setIsSaving] = useState(false);

    const onChange = useCallback(
      async (value: boolean) => {
        if (isSaving) return;

        try {
          setIsSaving(true);
          await setPreferences({ [preference]: value });
        } catch (error) {
          showErrorToast(error);
        } finally {
          setIsSaving(false);
        }
      },
      [isSaving, preference, setPreferences],
    );

    if (!isUser) {
      return null;
    }

    return (
      <PreferenceSwitch
        active={preferences[preference]}
        onChange={(value) => void onChange(value)}
        title={title}
        subtitleOn={subtitleOn}
        subtitleOff={subtitleOff}
      />
    );
  },
);

export { PreferenceToggle };
