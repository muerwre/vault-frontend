import { useCallback, useState } from 'react';

import classNames from 'classnames';
import { MessageCircleTextIcon } from 'lucide-react';

import { useWindowSize } from '~/hooks/dom/useWindowSize';

import styles from './styles.module.scss';

interface Props {
  text?: string;
}

/**
 * Description of the photo on screen: open on wide screens and folded into an
 * icon on narrow ones, until a click says otherwise for all the photos.
 */
const PhotoSwipeDescription = ({ text }: Props) => {
  const { isTablet } = useWindowSize();
  const [chosen, setChosen] = useState<boolean>();
  const isOpen = chosen ?? !isTablet;

  const toggle = useCallback(() => setChosen(!isOpen), [isOpen]);

  if (!text) {
    return null;
  }

  return (
    <button
      type="button"
      className={classNames(styles.description, { [styles.open]: isOpen })}
      onClick={toggle}
      aria-expanded={isOpen}
      aria-label={isOpen ? undefined : 'Показать описание'}
    >
      {isOpen && <span className={styles.text}>{text}</span>}
      <MessageCircleTextIcon size={14} className={styles.icon} aria-hidden />
    </button>
  );
};

export { PhotoSwipeDescription };
