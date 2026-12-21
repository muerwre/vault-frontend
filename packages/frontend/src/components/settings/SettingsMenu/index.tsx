import { CornerDownLeftIcon } from 'lucide-react';
import Link from 'next/link';

import { Filler } from '~/components/common/Filler';
import { Group } from '~/components/common/Group';
import { Button } from '~/components/input/Button';
import { VerticalMenu } from '~/components/menu/VerticalMenu';
import { URLS } from '~/constants/urls';
import { ProfileSidebarHead } from '~/containers/profile/ProfileSidebarHead';

import styles from './styles.module.scss';

interface SettingsMenuProps {}

const SettingsMenu = () => (
  <Group>
    <ProfileSidebarHead />

    <Group>
      <VerticalMenu className={styles.menu}>
        <Link href={URLS.SETTINGS.BASE} passHref legacyBehavior>
          <VerticalMenu.Item>Настройки</VerticalMenu.Item>
        </Link>

        <Link href={URLS.SETTINGS.NOTES} passHref legacyBehavior>
          <VerticalMenu.Item>Заметки</VerticalMenu.Item>
        </Link>

        <Link href={URLS.SETTINGS.TRASH} passHref legacyBehavior>
          <VerticalMenu.Item>Удалённые посты</VerticalMenu.Item>
        </Link>
      </VerticalMenu>

      <Group horizontal>
        <Filler />

        <Button color="outline" iconLeft={<CornerDownLeftIcon size={20} />}>
          Выйти
        </Button>
      </Group>
    </Group>
  </Group>
);

export { SettingsMenu };
