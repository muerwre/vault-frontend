import { useEffect, useState } from 'react';

export interface PageScrollPosition {
  /** full height of the page */
  height: number;
  /** height of the visible area */
  screen: number;
  /** how far the visible area's bottom edge is from the page's bottom */
  toBottom: number;
}

const measure = (): PageScrollPosition => {
  const html = document.documentElement;
  const height = Math.max(document.body.scrollHeight, html.scrollHeight);
  const screen = window.innerHeight;

  return {
    height,
    screen,
    toBottom: Math.max(0, height - window.scrollY - screen),
  };
};

/**
 * Tracks the window scroll against the page's height. Comments and images
 * keep loading after the first render, so the page's size is observed too,
 * not only scrolls and resizes.
 */
export const usePageScrollPosition = (): PageScrollPosition | undefined => {
  const [position, setPosition] = useState<PageScrollPosition>();

  useEffect(() => {
    let frame = 0;

    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setPosition(measure()));
    };

    update();

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(update)
        : undefined;

    observer?.observe(document.body);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, []);

  return position;
};
