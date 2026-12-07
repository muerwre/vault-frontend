import { FC, useCallback } from 'react';

import classNames from 'classnames';
import { ArrowDownIcon } from 'lucide-react';
import { observer } from 'mobx-react-lite';

import { useAuth } from '~/hooks/auth/useAuth';
import { usePageScrollPosition } from '~/hooks/dom/usePageScrollPosition';

import styles from './styles.module.scss';

// the control only shows on pages longer than this many screens
const MIN_PAGE_SCREENS = 3;
// closer than this many screens to the bottom, it leads back to the top
const NEAR_BOTTOM_SCREENS = 2;

/**
 * A round button beside the post that jumps to the page's end, or back to
 * its top once the reader is near the end. It stacks above the submit
 * button, which only members see.
 */
const NodeScrollControl: FC = observer(() => {
  const { isUser, fetched } = useAuth();
  const position = usePageScrollPosition();

  const isShown =
    !!position && position.height > position.screen * MIN_PAGE_SCREENS;

  const goesUp =
    !!position && position.toBottom <= position.screen * NEAR_BOTTOM_SCREENS;

  const onClick = useCallback(() => {
    window.scrollTo({
      top: goesUp ? 0 : document.documentElement.scrollHeight,
      behavior: 'smooth',
    });
  }, [goesUp]);

  return (
    <div
      className={classNames(styles.wrap, {
        [styles.shown]: isShown,
        [styles.above_submit]: isUser && fetched,
      })}
    >
      <button
        type="button"
        className={classNames(styles.button, { [styles.up]: goesUp })}
        onClick={onClick}
        tabIndex={isShown ? 0 : -1}
        aria-hidden={!isShown}
        aria-label={goesUp ? 'Scroll to top' : 'Scroll to bottom'}
      >
        <ArrowDownIcon size={26} />
      </button>
    </div>
  );
});

export { NodeScrollControl };
