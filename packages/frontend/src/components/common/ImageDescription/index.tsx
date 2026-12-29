import { MouseEvent } from 'react';

import { MessageCircleTextIcon } from 'lucide-react';

import styles from './styles.module.scss';

interface Props {
  text?: string;
}

// the photo under it opens the viewer on click
const stopPropagation = (event: MouseEvent) => event.stopPropagation();

/**
 * An image's description, folded into an icon in the bottom right corner of
 * the closest positioned parent. Hovering that parent, focus or a tap
 * unfolds it.
 */
const ImageDescription = ({ text }: Props) => {
  if (!text) {
    return null;
  }

  return (
    <button
      type="button"
      className={styles.description}
      onClick={stopPropagation}
    >
      <MessageCircleTextIcon size={14} className={styles.icon} aria-hidden />
      <span className={styles.text}>{text}</span>
    </button>
  );
};

export { ImageDescription };
