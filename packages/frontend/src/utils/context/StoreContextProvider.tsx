import { createContext, PropsWithChildren, useContext } from 'react';

import { observer } from 'mobx-react-lite';

import { Store } from '~/store';

export const StoreContext = createContext<Store>(new Store());

export const StoreContextProvider = observer(
  ({ children, store }: PropsWithChildren<{ store: Store }>) => {
    if (!store.isHydrated) return null;

    return (
      <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
    );
  },
);

export const useStore = () => useContext(StoreContext);
