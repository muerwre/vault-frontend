import { createContext, PropsWithChildren, useContext } from 'react';

import { observer } from 'mobx-react-lite';

import { useNotificationSettings } from '~/hooks/notifications/useNotificationSettings';

interface NotificationProviderProps {}

const defaultValue = {
  available: false,
  enabled: false,
  hasNew: false,
  indicatorEnabled: false,
  toggleEnabled: () => {},
  markAsRead: () => {},
  refresh: () => Promise.resolve() as Promise<unknown>,
  lastSeen: null as Date | null | undefined,
};

const NotificationContext = createContext(defaultValue);

const NotificationProvider = observer(
  ({ children }: PropsWithChildren<NotificationProviderProps>) => {
    const value = useNotificationSettings();

    return (
      <NotificationContext.Provider value={value}>
        {children}
      </NotificationContext.Provider>
    );
  },
);

export const useNotifications = () => useContext(NotificationContext);

export { NotificationProvider };
