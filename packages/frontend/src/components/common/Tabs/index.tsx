import {
  createContext,
  PropsWithChildren,
  useContext,
  useMemo,
  useState,
} from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

interface TabProps {
  items: string[];
}

const TabContext = createContext({
  activeTab: 0,
  setActiveTab: (activeTab: number) => {},
});

const HorizontalList = ({ items }: TabProps) => {
  const { activeTab, setActiveTab } = useContext(TabContext);

  return (
    <div className={styles.tabs}>
      {items.map((it, index) => (
        <div
          className={classNames(styles.tab, {
            [styles.active]: activeTab === index,
          })}
          onClick={() => setActiveTab(index)}
          key={it}
        >
          {it}
        </div>
      ))}
    </div>
  );
};

const Content = ({ children }: PropsWithChildren<any>) => {
  const { activeTab } = useContext(TabContext);
  const notEmptyChildren = useMemo(() => {
    if (!Array.isArray(children)) {
      return [children];
    }

    return children.filter((it) => it);
  }, [children]);

  if (
    Array.isArray(notEmptyChildren) &&
    notEmptyChildren.length - 1 < activeTab
  ) {
    return notEmptyChildren[notEmptyChildren.length - 1];
  }

  return notEmptyChildren[activeTab];
};

const Tabs = function ({ children }) {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <TabContext.Provider value={{ activeTab, setActiveTab }}>
      {children}
    </TabContext.Provider>
  );
};

Tabs.Horizontal = HorizontalList;
Tabs.Content = Content;

export { Tabs };
