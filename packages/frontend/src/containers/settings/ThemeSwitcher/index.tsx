import { FC, useCallback } from 'react';

import classNames from 'classnames';

import { Card } from '~/components/common/Card';
import { Group } from '~/components/common/Group';
import { Theme, themeColors } from '~/constants/themes';
import { useAuth } from '~/hooks/auth/useAuth';
import { usePreferences } from '~/hooks/auth/usePreferences';
import { showErrorToast } from '~/utils/errors/showToast';
import { useTheme } from '~/utils/providers/ThemeProvider';

import styles from './styles.module.scss';

interface ThemeSwitcherProps {}

/** Picks the theme; a logged-in user's pick is kept with their account. */
const ThemeSwitcher: FC<ThemeSwitcherProps> = () => {
  const { theme, setTheme } = useTheme();
  const { isUser } = useAuth();
  const { setPreferences } = usePreferences();

  const pick = useCallback(
    (next: Theme) => {
      setTheme(next);

      if (isUser) {
        setPreferences({ theme: next }).catch(showErrorToast);
      }
    },
    [setTheme, isUser, setPreferences],
  );

  return (
    <Group horizontal className={styles.themes}>
      {Object.entries(themeColors).map(([id, item]) => (
        <Card
          key={id}
          className={classNames(styles.card, {
            [styles.active]: theme === id,
          })}
          style={{ background: item.background }}
          role="button"
          onClick={() => pick(id as Theme)}
        >
          <Group>
            <div className={styles.palette}>
              {[...item.colors].reverse().map((color) => (
                <div
                  key={color}
                  className={styles.sample}
                  style={{ background: color }}
                />
              ))}
            </div>
            <div className={styles.title}>{item.name}</div>
          </Group>
        </Card>
      ))}
    </Group>
  );
};

export { ThemeSwitcher };
