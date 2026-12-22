import { useLoginLogoutRestore } from '~/hooks/auth/useLoginLogoutRestore';
import { useUser } from '~/hooks/auth/useUser';
import { useIsMounted } from '~/hooks/dom/useIsMounted';
import { useAuthStore } from '~/store/auth/useAuthStore';

export const useAuth = () => {
  const { user } = useUser();
  const auth = useAuthStore();
  const isMounted = useIsMounted();

  const { login, logout } = useLoginLogoutRestore();

  return {
    user,
    logout,
    login,
    // The server renders every page logged out; the stored login counts only
    // after the first client render, or hydration would not match.
    isUser: isMounted && auth.isUser,
    setToken: auth.setToken,
    isTester: isMounted && auth.isTester,
    fetched: auth.fetched,
  };
};
