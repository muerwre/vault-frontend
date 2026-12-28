import { PropsWithChildren, useEffect, useRef, useState } from 'react';

import { SiteSection } from '~/hooks/navigation/useActiveSection';

import styles from './styles.module.scss';

/** Width of the dash relative to the label above it. */
const DASH_SCALE = 0.9;

interface Props {
  active: SiteSection | null;
}

/** Header links with a dash under the one marked `aria-current`. */
export const HeaderNav = ({ active, children }: PropsWithChildren<Props>) => {
  const ref = useRef<HTMLDivElement>(null);
  const [dash, setDash] = useState<{ center: number; width: number }>();

  // The row is as wide as its links, so its size changes whenever they move.
  // The observer also reports once right after it starts.
  useEffect(() => {
    const row = ref.current;

    if (!row) {
      return;
    }

    const observer = new ResizeObserver(() => {
      const item = row.querySelector<HTMLElement>('[aria-current]');

      if (!item) {
        setDash((current) => current && { ...current, width: 0 });
        return;
      }

      const { paddingLeft, paddingRight } = getComputedStyle(item);
      const left = parseFloat(paddingLeft);
      const label = item.offsetWidth - left - parseFloat(paddingRight);

      setDash({
        center: item.offsetLeft + left + label / 2,
        width: label * DASH_SCALE,
      });
    });

    observer.observe(row);

    return () => observer.disconnect();
  }, [active]);

  return (
    <div className={styles.row} ref={ref}>
      {children}

      {dash && (
        <span
          className={styles.dash}
          style={{ left: dash.center, width: dash.width }}
          data-testid="header-dash"
          aria-hidden
        />
      )}
    </div>
  );
};
