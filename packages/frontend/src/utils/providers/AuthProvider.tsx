import { createContext, PropsWithChildren, useContext } from 'react';

import { observer } from 'mobx-react-lite';

import { EMPTY_USER } from '~/constants/auth';
import { useAuth } from '~/hooks/auth/useAuth';
import { useOauthEventListeners } from '~/hooks/auth/useOauthEventListeners';
import { useRegisterRedirect } from '~/hooks/auth/useRegisterRedirect';
import { useRestorePasswordRedirect } from '~/hooks/auth/useRestorePasswordRedirect';
import { useSessionCookie } from '~/hooks/auth/useSessionCookie';
import { useThemePreferenceSync } from '~/hooks/auth/useThemePreferenceSync';

interface AuthProviderContextType extends ReturnType<typeof useAuth> {}

const AuthContext = createContext<AuthProviderContextType>({
  user: EMPTY_USER,
  isUser: false,
  isTester: false,
  logout: () => {},
  login: async () => EMPTY_USER,
  setToken: () => {},
  fetched: false,
});

export const AuthProvider = observer(({ children }: PropsWithChildren) => {
  const value = useAuth();

  useOauthEventListeners();
  useRestorePasswordRedirect();
  useRegisterRedirect();
  useSessionCookie();
  useThemePreferenceSync();

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
});

export const useAuthProvider = () => useContext(AuthContext);
