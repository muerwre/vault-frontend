import { VFC } from 'react';

import { observer } from 'mobx-react-lite';

import { SidebarStack } from '~/components/sidebar/SidebarStack';
import { SidebarStackCard } from '~/components/sidebar/SidebarStackCard';
import { SidebarWrapper } from '~/components/sidebar/SidebarWrapper';
import { SidebarName } from '~/constants/sidebar';
import { ShelfSearch } from '~/containers/shelf/ShelfSearch';
import { usePreferences } from '~/hooks/auth/usePreferences';
import { SidebarComponentProps } from '~/types/sidebar';

import styles from './styles.module.scss';

type ShelfSidebarProps = SidebarComponentProps<SidebarName.Shelf>;

/** Book search, for members who turned the shelf on. */
const ShelfSidebar: VFC<ShelfSidebarProps> = observer(({ onRequestClose }) => {
  const { preferences } = usePreferences();

  return (
    <SidebarWrapper onClose={onRequestClose}>
      <SidebarStack>
        <SidebarStackCard
          headerFeature="close"
          title="Поиск книг"
          onBackPress={onRequestClose}
        >
          <div className={styles.wrap}>
            <div className={styles.content}>
              {preferences.shelf ? (
                <ShelfSearch />
              ) : (
                <div className={styles.off}>
                  Шелф выключен: включи его в настройках профиля
                </div>
              )}
            </div>
          </div>
        </SidebarStackCard>
      </SidebarStack>
    </SidebarWrapper>
  );
});

export { ShelfSidebar };
