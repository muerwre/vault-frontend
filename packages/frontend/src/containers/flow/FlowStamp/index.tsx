import { FormEvent, useCallback, useMemo } from 'react';

import classNames from 'classnames';
import { SearchIcon, XIcon } from 'lucide-react';

import { Card } from '~/components/common/Card';
import { NodeHorizontalCard } from '~/components/common/NodeHorizontalCard';
import { SubTitle } from '~/components/common/SubTitle';
import { SearchInput } from '~/components/input/SearchInput';
import styles from '~/containers/flow/FlowStamp/styles.module.scss';
import { useFlowContext } from '~/utils/providers/FlowProvider';
import { useSearchContext } from '~/utils/providers/SearchProvider';

import { FlowSearchResults } from './components/FlowSearchResults';

interface Props {
  isFluid: boolean;
  onToggleLayout: () => void;
}

const FlowStamp = ({ isFluid, onToggleLayout }: Props) => {
  const {
    searchText,
    hasMore: searchHasMore,
    searchIsLoading,
    searchResults,
    setSearchText,
    loadMore: onSearchLoadMore,
  } = useSearchContext();

  const { recent, updates } = useFlowContext();

  const onSearchSubmit = useCallback((event: FormEvent) => {
    event.preventDefault();
  }, []);

  const onClearSearch = useCallback(() => setSearchText(''), [setSearchText]);

  const onKeyUp = useCallback(
    (event) => {
      if (event.key !== 'Escape') return;
      onClearSearch();
      event.target.blur();
    },
    [onClearSearch],
  );

  // oxlint-disable-next-line no-unused-vars
  const after = useMemo(
    () =>
      searchText ? (
        <XIcon
          size={22}
          className={styles.close_icon}
          onClick={onClearSearch}
        />
      ) : (
        <SearchIcon size={22} className={styles.search_icon} />
      ),
    [onClearSearch, searchText],
  );

  return (
    <div className={styles.wrap}>
      <Card className={styles.search}>
        <form onSubmit={onSearchSubmit}>
          <SearchInput
            value={searchText}
            handler={setSearchText}
            placeholder="Поиск"
            onKeyUp={onKeyUp}
          />
        </form>
      </Card>

      {searchText ? (
        <Card className={styles.grid}>
          <SubTitle>Результаты поиска</SubTitle>

          <div className={classNames(styles.items, styles.scrollable)}>
            <FlowSearchResults
              hasMore={searchHasMore}
              isLoading={searchIsLoading}
              results={searchResults}
              onLoadMore={onSearchLoadMore}
            />
          </div>
        </Card>
      ) : (
        <Card
          className={classNames(styles.grid, {
            [styles.noUpdates]: !updates.length,
          })}
        >
          <SubTitle>Что нового?</SubTitle>

          {updates.length > 0 && (
            <div className={classNames(styles.items, styles.updates)}>
              {updates.map((node) => (
                <NodeHorizontalCard node={node} key={node.id} hasNew />
              ))}
            </div>
          )}

          {recent.length > 0 && (
            <div className={classNames(styles.items, styles.recent)}>
              {recent.map((node) => (
                <NodeHorizontalCard node={node} key={node.id} />
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
};

export { FlowStamp };
