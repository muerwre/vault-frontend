import { CSSProperties, useCallback, useMemo, useState } from 'react';

import styles from '~/styles/common/skeleton.module.scss';
import { normalizeBrightColor } from '~/utils/color';

/**
 * A skeleton shown in an image's place until it loads or fails: a background
 * on the image itself, so its box has to be known from its styles or size.
 * Spread `ref`, `onLoad` and `onError` on the image.
 */
export const useImageSkeleton = (color?: string) => {
  const [loading, setLoading] = useState(true);
  const stop = useCallback(() => setLoading(false), []);

  // a server-rendered image may be done before there is anyone to hear of it
  const ref = useCallback(
    (image: HTMLImageElement | null) => {
      if (image?.complete && image.currentSrc) {
        stop();
      }
    },
    [stop],
  );

  const style = useMemo<CSSProperties | undefined>(
    () =>
      loading && color
        ? { backgroundColor: normalizeBrightColor(color) }
        : undefined,
    [loading, color],
  );

  return {
    ref,
    onLoad: stop,
    onError: stop,
    className: loading ? styles.skeleton : undefined,
    style,
  };
};
