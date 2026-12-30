import { MouseEvent, useCallback, useState } from 'react';

import Tippy from '@tippyjs/react';
import classNames from 'classnames';
import { MessageCircleTextIcon } from 'lucide-react';
import type { Instance } from 'tippy.js';

import styles from './styles.module.scss';

interface Props {
  text?: string;
  /** bottom corner of the image it sits in */
  side?: 'left' | 'right';
  /**
   * The image is in the bottom right corner of its grid, where a page may set
   * `--image_grid_corner_bottom` to keep the description off what lies there.
   */
  inCorner?: boolean;
}

// the photo under it opens the viewer on click
const stopPropagation = (event: MouseEvent) => event.stopPropagation();

// already read out as the button's own text
const tooltipAria = { content: null } as const;

/**
 * An image's description, folded into an icon in a bottom corner of the
 * closest positioned parent. Hovering that parent, focus or a tap
 * unfolds it; an image too small for the text shows it in a tooltip instead.
 */
const ImageDescription = ({ text, side = 'right', inCorner }: Props) => {
  const [hoverTarget, setHoverTarget] = useState<Element>();

  const onRef = useCallback((element: HTMLButtonElement | null) => {
    // On a touch screen a tap on the image opens the viewer, so only the
    // icon shows the tooltip there.
    if (element?.parentElement && matchMedia('(hover: hover)').matches) {
      setHoverTarget(element.parentElement);
    }
  }, []);

  // the styles know which images are too small
  const onShow = useCallback(({ reference }: Instance) => {
    const isFolded = getComputedStyle(reference).getPropertyValue(
      '--image_description_folded',
    );

    return isFolded.trim() ? undefined : false;
  }, []);

  if (!text) {
    return null;
  }

  return (
    <Tippy
      content={text}
      onShow={onShow}
      triggerTarget={hoverTarget}
      trigger={hoverTarget ? 'mouseenter focusin' : 'click'}
      aria={tooltipAria}
    >
      <button
        ref={onRef}
        type="button"
        className={classNames(styles.description, {
          [styles.left]: side === 'left',
          [styles.corner]: inCorner,
        })}
        onClick={stopPropagation}
      >
        <MessageCircleTextIcon size={14} className={styles.icon} aria-hidden />
        <span className={styles.text}>{text}</span>
      </button>
    </Tippy>
  );
};

export { ImageDescription };
