import { createContext, PropsWithChildren, useContext } from 'react';

import { INodeRelated } from '~/types/node';

interface NodeRelatedProviderProps {
  related: INodeRelated;
  isLoading: boolean;
}

const NodeRelatedContext = createContext<NodeRelatedProviderProps>({
  related: { albums: {}, similar: [] },
  isLoading: false,
});

export const NodeRelatedContextProvider = ({
  children,
  ...rest
}: PropsWithChildren<NodeRelatedProviderProps>) => (
  <NodeRelatedContext.Provider value={rest}>
    {children}
  </NodeRelatedContext.Provider>
);

export const useNodeRelatedContext = () =>
  useContext<NodeRelatedProviderProps>(NodeRelatedContext);
