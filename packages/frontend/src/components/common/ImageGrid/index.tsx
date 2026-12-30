import { useCallback } from 'react';

import { ImageDescription } from '~/components/common/ImageDescription';
import { MosaicCell, MosaicGrid } from '~/components/common/MosaicGrid';
import { SkeletonImage } from '~/components/common/SkeletonImage';
import { imagePresets } from '~/constants/urls';
import { IFile } from '~/types';
import { getURL } from '~/utils/dom';
import { getFileSrcSet } from '~/utils/srcset';

import styles from './styles.module.scss';

interface ImageGridProps {
  files: IFile[];
  onClick: (file: IFile) => void;
  /** the `sizes` attribute of a cell's image */
  getSizes?: (cell: MosaicCell) => string;
  /** see `MosaicGrid` */
  maxHeight?: number | ((count: number) => number);
  /** see `MosaicGrid` */
  groupSize?: number;
  /** see `MosaicGrid` */
  initialRatio?: number;
  /** bottom corner of an image its description sits in */
  descriptionSide?: 'left' | 'right';
}

const getSize = (file: IFile) =>
  file.metadata?.width && file.metadata?.height
    ? { width: file.metadata.width, height: file.metadata.height }
    : undefined;

const getKey = (file: IFile) => file.id;

// content column takes the whole screen on tablets and about half on desktop
const sizesOf = (cell: MosaicCell) =>
  `(max-width: 1024px) ${Math.ceil(cell.width * 100)}vw, ${Math.ceil(
    cell.width * 50,
  )}vw`;

const isCorner = (cell: MosaicCell) =>
  cell.x + cell.width > 0.999 && cell.y + cell.height > 0.999;

const ImageGrid = ({
  files,
  onClick,
  getSizes = sizesOf,
  maxHeight,
  groupSize,
  initialRatio,
  descriptionSide,
}: ImageGridProps) => {
  const renderItem = useCallback(
    (file: IFile, cell: MosaicCell) => (
      <>
        <SkeletonImage
          dominantColor={file.metadata?.dominant_color}
          srcSet={getFileSrcSet(file)}
          src={getURL(file, imagePresets['300'])}
          alt={file.metadata?.description || file.name}
          className={styles.image}
          sizes={getSizes(cell)}
          loading="lazy"
          onClick={() => onClick(file)}
        />
        <ImageDescription
          text={file.metadata?.description}
          side={descriptionSide}
          inCorner={isCorner(cell)}
        />
      </>
    ),
    [onClick, getSizes, descriptionSide],
  );

  return (
    <MosaicGrid
      items={files}
      getSize={getSize}
      getKey={getKey}
      renderItem={renderItem}
      maxHeight={maxHeight}
      groupSize={groupSize}
      initialRatio={initialRatio}
    />
  );
};

export { ImageGrid };
