import { useCallback, useMemo } from 'react';

import { ImageGrid } from '~/components/common/ImageGrid';
import { MosaicCell } from '~/components/common/MosaicGrid';
import { NodeComponentProps } from '~/constants/node';
import { useWindowSize } from '~/hooks/dom/useWindowSize';
import { useImageModal } from '~/hooks/navigation/useImageModal';
import { useNodeImages } from '~/hooks/node/useNodeImages';
import { IFile } from '~/types';
import { hasImageSize } from '~/utils/image';

import styles from './styles.module.scss';

const getSizes = (cell: MosaicCell) => `${Math.ceil(cell.width * 100)}vw`;

/**
 * How a node's photos are packed: the most of them in a group, and how wide a
 * group is for its height on a desktop. The more photos, the smaller each.
 */
const getPacking = (count: number) => {
  if (count >= 10) return { groupSize: 6, ratio: 5.5, narrowHeight: 400 };
  if (count >= 6) return { groupSize: 4, ratio: 3.8, narrowHeight: 480 };
  if (count >= 4) return { groupSize: 4, ratio: 3.2, narrowHeight: 640 };
  return { groupSize: 4, ratio: 2.8, narrowHeight: 640 };
};

// typical phone width, px, for the first render, before the real one is known
const NARROW_WIDTH = 390;

const MIN_HEIGHT = 240;
// heights are rounded to this step, px, so small resizes keep the layout
const HEIGHT_STEP = 20;
/** Part of the window's height a group may take. */
const MAX_WINDOW_SHARE = 0.65;

/** All photos of a node at once, across the whole window. */
const NodeImageGridBlock = ({ node }: NodeComponentProps) => {
  const showImageModal = useImageModal();
  const { innerWidth, innerHeight } = useWindowSize();
  const images = useNodeImages(node);
  const files = useMemo(() => images.filter(hasImageSize), [images]);

  const { groupSize, ratio, narrowHeight } = getPacking(files.length);

  // unknown until mounted
  const wideHeight = innerWidth
    ? Math.max(
        MIN_HEIGHT,
        Math.round(
          Math.min(innerWidth / ratio, innerHeight * MAX_WINDOW_SHARE) /
            HEIGHT_STEP,
        ) * HEIGHT_STEP,
      )
    : Infinity;

  const onClick = useCallback(
    (file: IFile) => showImageModal(files, files.indexOf(file)),
    [files, showImageModal],
  );

  // Both are rendered and css shows one: the server can't know the screen, and
  // picking after mount would make the page jump. Images of the hidden one are
  // lazy, so they never load.
  return (
    <div className={styles.wrap}>
      <div className={styles.wide}>
        <ImageGrid
          files={files}
          onClick={onClick}
          getSizes={getSizes}
          maxHeight={wideHeight}
          groupSize={groupSize}
          initialRatio={ratio}
        />
      </div>

      {/* no room for many photos in a row */}
      <div className={styles.narrow}>
        <ImageGrid
          files={files}
          onClick={onClick}
          getSizes={getSizes}
          maxHeight={narrowHeight}
          initialRatio={NARROW_WIDTH / narrowHeight}
        />
      </div>
    </div>
  );
};

export { NodeImageGridBlock };
