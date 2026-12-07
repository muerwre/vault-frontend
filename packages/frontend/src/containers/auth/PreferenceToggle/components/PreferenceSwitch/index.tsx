import { FC, useCallback } from 'react';

import { Toggle } from '~/components/input/Toggle';

import styles from './styles.module.scss';

interface Props {
  active?: boolean;
  onChange?: (val: boolean) => void;
  title: string;
  /** Under the title while on; none when absent. */
  subtitleOn?: string;
  /** Under the title while off; the "on" one when absent. */
  subtitleOff?: string;
}

/** A labelled switch, as Boris and the profile settings show it. */
const PreferenceSwitch: FC<Props> = ({
  active,
  onChange,
  title,
  subtitleOn,
  subtitleOff,
}) => {
  const onToggle = useCallback(() => {
    if (!onChange) {
      return;
    }

    onChange(!active);
  }, [onChange, active]);

  const subtitle = active ? subtitleOn : (subtitleOff ?? subtitleOn);

  return (
    <div className={styles.wrap}>
      <div className={styles.toggle}>
        <Toggle value={active} handler={onChange} color="primary" />
      </div>

      <div className={styles.left} onClick={onToggle}>
        <div className={styles.title}>{title}</div>
        {!!subtitle && <div className={styles.subtitle}>{subtitle}</div>}
      </div>
    </div>
  );
};

export { PreferenceSwitch };
