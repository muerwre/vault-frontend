import { Tabs } from '~/components/common/Tabs';

import styles from './styles.module.scss';

interface Props {
  is_own: boolean;
}

const ProfileTabs = ({ is_own }: Props) => {
  const items = ['Профиль', 'Сообщения', ...(is_own ? ['Настройки'] : [])];

  return (
    <div className={styles.wrap}>
      <Tabs.Horizontal items={items} />
    </div>
  );
};

export { ProfileTabs };
