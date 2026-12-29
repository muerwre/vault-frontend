import { useEffect, useState } from 'react';

import { IFile } from '~/types';

/** How long each photo stays before the next one fades in. */
const SLIDE_INTERVAL = 10_000;

/** Goes round the photos; returns the index of the one shown now. */
export const useSlideshow = (images: IFile[]) => {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    setCurrent(0);

    if (images.length < 2) {
      return;
    }

    const timer = setInterval(
      () => setCurrent((index) => (index + 1) % images.length),
      SLIDE_INTERVAL,
    );

    return () => clearInterval(timer);
  }, [images]);

  return current;
};
