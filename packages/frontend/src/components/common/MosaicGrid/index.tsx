import {
  CSSProperties,
  Key,
  ReactNode,
  useEffect,
  useMemo,
  useState,
} from 'react';

import classNames from 'classnames';

import { getMosaicLayout, MAX_ARRANGED, MosaicCell } from './layout';
import styles from './styles.module.scss';

export interface MosaicSize {
  width: number;
  height: number;
}

interface MosaicGridProps<T> {
  items: T[];
  /** items without a positive size are left out */
  getSize: (item: T) => MosaicSize | undefined;
  getKey: (item: T) => Key;
  /** content should fill its cell, e.g. an `object-fit: cover` image */
  renderItem: (item: T, cell: MosaicCell) => ReactNode;
  gap?: number;
  /**
   * several items fill the width, each group of them at most this tall, px;
   * a function gets the item count
   */
  maxHeight?: number | ((count: number) => number);
  /** most items stacked as one group when there are many; 6 at the most */
  groupSize?: number;
  /**
   * width / height a group is expected to end up with, used until the block is
   * measured, so server-rendered pages keep their height; also while
   * `maxHeight` is not finite
   */
  initialRatio?: number;
  /** a lone item is at most this tall, px, narrowing to keep its shape */
  singleMaxHeight?: number;
  className?: string;
}

const isValidSize = (size?: MosaicSize): size is MosaicSize =>
  !!size &&
  Number.isFinite(size.width) &&
  Number.isFinite(size.height) &&
  size.width > 0 &&
  size.height > 0;

const EDGE = 1e-6;

const percent = (fraction: number) => `${(fraction * 100).toFixed(4)}%`;

// cells off the block's edge leave half a gap
const inset = (fraction: number, gap: number) =>
  fraction < EDGE ? '0' : `calc(${percent(fraction)} + ${gap / 2}px)`;

const cellStyle = (cell: MosaicCell, gap: number): CSSProperties => ({
  left: inset(cell.x, gap),
  top: inset(cell.y, gap),
  right: inset(1 - cell.x - cell.width, gap),
  bottom: inset(1 - cell.y - cell.height, gap),
});

const defaultMaxHeight = (count: number) =>
  count >= 10 ? 240 : count >= 6 ? 300 : 400;

// widths are rounded to this step, px, so small resizes keep the layout
const WIDTH_STEP = 20;

/** Width of an element as it resizes; 0 until measured. */
const useWidth = (element: HTMLElement | null) => {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!element) {
      return;
    }

    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width / WIDTH_STEP) * WIDTH_STEP),
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return width;
};

/** Items of known proportions packed into a full-width block, cropped to fit. */
const MosaicGrid = <T,>({
  items,
  getSize,
  getKey,
  renderItem,
  gap = 4,
  singleMaxHeight = 300,
  maxHeight = defaultMaxHeight,
  groupSize,
  initialRatio,
  className,
}: MosaicGridProps<T>) => {
  const sized = useMemo(
    () =>
      items.flatMap((item) => {
        const size = getSize(item);
        return isValidSize(size)
          ? [{ item, ratio: size.width / size.height }]
          : [];
      }),
    [items, getSize],
  );

  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const width = useWidth(element);
  const groupHeight =
    typeof maxHeight === 'function' ? maxHeight(sized.length) : maxHeight;

  const layout = useMemo(
    () =>
      getMosaicLayout(
        sized.map((it) => it.ratio),
        width && Number.isFinite(groupHeight)
          ? width / groupHeight
          : initialRatio,
        groupSize,
      ),
    [sized, width, groupHeight, groupSize, initialRatio],
  );

  if (!sized.length) {
    return null;
  }

  const style: CSSProperties =
    sized.length === 1
      ? {
          aspectRatio: `${layout.ratio}`,
          maxWidth: `${singleMaxHeight * layout.ratio}px`,
        }
      : {
          aspectRatio: `${layout.ratio}`,
          // holds the block in until its width is known
          maxHeight:
            sized.length <= MAX_ARRANGED && Number.isFinite(groupHeight)
              ? `${groupHeight}px`
              : undefined,
        };

  return (
    <div
      ref={setElement}
      className={classNames(styles.grid, className)}
      style={style}
    >
      {layout.cells.map((cell) => {
        const { item } = sized[cell.index];

        return (
          <div
            key={getKey(item)}
            className={styles.cell}
            style={cellStyle(cell, gap)}
          >
            {renderItem(item, cell)}
          </div>
        );
      })}
    </div>
  );
};

export { MosaicGrid };
export type { MosaicCell };
