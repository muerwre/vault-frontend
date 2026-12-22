import { PropsWithChildren } from 'react';

import { observer } from 'mobx-react-lite';

import { useAuth } from '~/hooks/auth/useAuth';

interface Props {}

const Superpower = observer(({ children }: PropsWithChildren<Props>) => {
  const { isTester } = useAuth();

  if (!isTester) return null;

  return <>{children}</>;
});

export { Superpower };
