import { FC } from 'react';

import { SHELF_SCOPES } from '@vault/common/constants';
import { BookOpenIcon, DownloadIcon, UsersIcon } from 'lucide-react';

import { Card } from '~/components/common/Card';
import { Container } from '~/components/common/Container';
import { HorizontalMenu } from '~/components/menu/HorizontalMenu';
import { ShelfBooks } from '~/containers/shelf/ShelfBooks';
import { ShelfDownload } from '~/containers/shelf/ShelfDownload';
import { useShelfSection } from '~/hooks/shelf/useShelfSection';
import { useShelfStatus } from '~/hooks/shelf/useShelfStatus';

import styles from './styles.module.scss';

/** The book shelf: the viewer's books, everyone's shared ones, and the search for more. */
const ShelfLayout: FC = () => {
  const { section, setSection } = useShelfSection();
  const { searchAvailable } = useShelfStatus();

  return (
    <Container>
      <div className={styles.wrap}>
        <HorizontalMenu className={styles.menu}>
          <HorizontalMenu.Item
            color="green"
            icon={<BookOpenIcon size={20} />}
            active={section === 'mine'}
            onClick={() => setSection('mine')}
            stretchy
          >
            Мои
          </HorizontalMenu.Item>

          <HorizontalMenu.Item
            color="orange"
            icon={<UsersIcon size={20} />}
            active={section === 'shared'}
            onClick={() => setSection('shared')}
            stretchy
          >
            Общие
          </HorizontalMenu.Item>

          {(searchAvailable || section === 'download') && (
            <HorizontalMenu.Item
              color="yellow"
              icon={<DownloadIcon size={20} />}
              active={section === 'download'}
              onClick={() => setSection('download')}
              stretchy
            >
              Найти
            </HorizontalMenu.Item>
          )}
        </HorizontalMenu>

        <Card className={styles.card}>
          {section === 'mine' && (
            <ShelfBooks key="mine" scope={SHELF_SCOPES.MINE} />
          )}

          {section === 'shared' && (
            <ShelfBooks key="shared" scope={SHELF_SCOPES.SHARED} />
          )}

          {section === 'download' &&
            (searchAvailable === false ? (
              <div className={styles.unavailable}>
                Поиск книг сейчас недоступен: ни один каталог не отвечает.
                Загляните позже.
              </div>
            ) : (
              <ShelfDownload />
            ))}
        </Card>
      </div>
    </Container>
  );
};

export { ShelfLayout };
