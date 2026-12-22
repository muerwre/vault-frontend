import { PropsWithChildren } from 'react';

import { SWRConfig, SWRConfiguration } from 'swr';

const config: SWRConfiguration = {
  revalidateOnFocus: false,
};

export const SWRConfigProvider = ({ children }: PropsWithChildren) => (
  <SWRConfig value={config}>{children}</SWRConfig>
);
