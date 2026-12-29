import { MouseEvent, useCallback, useEffect, useMemo, useState } from 'react';

import classNames from 'classnames';
import isBefore from 'date-fns/isBefore';
import { observer } from 'mobx-react-lite';

import { Anchor } from '~/components/common/Anchor';
import { Authorized } from '~/components/common/Authorized';
import { Filler } from '~/components/common/Filler';
import { Logo } from '~/components/common/Logo';
import { Button } from '~/components/input/Button';
import { Role } from '~/constants/auth';
import { Dialog } from '~/constants/modal/dialog';
import { SidebarName } from '~/constants/sidebar';
import { URLS } from '~/constants/urls';
import { useAuth } from '~/hooks/auth/useAuth';
import { useScrollTop } from '~/hooks/dom/useScrollTop';
import { useFlow } from '~/hooks/flow/useFlow';
import { useModal } from '~/hooks/modal/useModal';
import { useActiveSection } from '~/hooks/navigation/useActiveSection';
import { useUpdates } from '~/hooks/updates/useUpdates';
import { useNotifications } from '~/utils/providers/NotificationProvider';
import { useSidebar } from '~/utils/providers/SidebarProvider';

import { HeaderNav } from '../HeaderNav';
import { UserButtonWithNotifications } from '../UserButtonWithNotifications';

import styles from './styles.module.scss';

export interface HeaderProps {}

const Header = observer(() => {
  const [isScrolled, setIsScrolled] = useState(false);
  const { showModal } = useModal();
  const { isUser, user, fetched } = useAuth();
  const { open: openSidebar } = useSidebar();

  const openShelf = useCallback(
    (event: MouseEvent) => {
      event.preventDefault();
      openSidebar(SidebarName.Shelf, {});
    },
    [openSidebar],
  );
  const { hasFlowUpdates, hasLabUpdates } = useFlow();
  const { borisCommentedAt, pendingRegistrations } = useUpdates();
  const { indicatorEnabled } = useNotifications();
  const section = useActiveSection();

  const onLogin = useCallback(() => {
    umami.track('login-button');
    showModal(Dialog.Login, {});
  }, [showModal]);

  // oxlint-disable-next-line no-unused-vars
  const onRegister = useCallback(() => {
    showModal(Dialog.RegisterRequest, {});
  }, [showModal]);

  const top = useScrollTop();

  const hasBorisUpdates = useMemo(
    () =>
      isUser &&
      !indicatorEnabled &&
      borisCommentedAt &&
      ((fetched && !user.last_seen_boris) ||
        isBefore(new Date(user.last_seen_boris), new Date(borisCommentedAt))),
    [isUser, indicatorEnabled, borisCommentedAt, fetched, user.last_seen_boris],
  );

  // Needed for SSR
  useEffect(() => {
    setIsScrolled(top > 10);
  }, [top]);

  return (
    <header
      className={classNames(styles.wrap, { [styles.is_scrolled]: isScrolled })}
    >
      <div className={styles.container}>
        <div
          className={classNames(styles.logo_wrapper, {
            [styles.guest]: !isUser,
          })}
        >
          <Logo />
        </div>

        <Filler className={styles.filler} />

        <nav
          className={classNames(styles.plugs, {
            [styles.active]: true,
          })}
        >
          <Authorized hydratedOnly>
            <HeaderNav active={section}>
              <Anchor
                className={classNames(styles.item, {
                  [styles.has_dot]: hasFlowUpdates && !indicatorEnabled,
                })}
                href={URLS.BASE}
                aria-current={section === 'flow' || undefined}
              >
                ФЛОУ
              </Anchor>

              <Anchor
                className={classNames(styles.item, styles.lab, {
                  [styles.has_dot]: hasLabUpdates && !indicatorEnabled,
                })}
                href={URLS.LAB}
                aria-current={section === 'lab' || undefined}
              >
                ЛАБ
              </Anchor>

              {!!user.preferences?.shelf && (
                <a
                  className={styles.item}
                  href={`?sidebar=${SidebarName.Shelf}`}
                  onClick={openShelf}
                >
                  ШЕЛФ
                </a>
              )}

              <Anchor
                className={classNames(styles.item, styles.boris, {
                  [styles.has_dot]: hasBorisUpdates && !indicatorEnabled,
                })}
                href={URLS.BORIS}
                aria-current={section === 'boris' || undefined}
              >
                БОРИС
              </Anchor>

              {user.role === Role.Admin && (
                <Anchor
                  className={classNames(styles.item, styles.admin, {
                    [styles.has_dot]: pendingRegistrations > 0,
                  })}
                  href={URLS.ADMIN.BASE}
                  aria-current={section === 'admin' || undefined}
                >
                  АДМ
                </Anchor>
              )}
            </HeaderNav>
          </Authorized>
        </nav>

        <div className={styles.right_buttons}>
          {isUser && <UserButtonWithNotifications />}

          {!isUser && (
            <Button className={styles.user_button} onClick={onLogin} round>
              Вдох
            </Button>
          )}
        </div>
      </div>
    </header>
  );
});

export { Header };
