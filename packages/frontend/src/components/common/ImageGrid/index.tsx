import { FC, useCallback } from 'react';

import { MosaicCell, MosaicGrid } from '~/components/common/MosaicGrid';
import { imagePresets } from '~/constants/urls';
import { IFile } from '~/types';
import { getURL } from '~/utils/dom';
import { getFileSrcSet } from '~/utils/srcset';

import styles from './styles.module.scss';

interface ImageGridProps {
  files: IFile[];
  onClick: (file: IFile) => void;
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

const ImageGrid: FC<ImageGridProps> = ({ files, onClick }) => {
  const renderItem = useCallback(
    (file: IFile, cell: MosaicCell) => (
      <img
        srcSet={getFileSrcSet(file)}
        src={getURL(file, imagePresets['300'])}
        alt={file.name}
        className={styles.image}
        sizes={sizesOf(cell)}
        loading="lazy"
        onClick={() => onClick(file)}
      />
    ),
    [onClick],
  );

  return (
    <MosaicGrid
      items={files}
      getSize={getSize}
      getKey={getKey}
      renderItem={renderItem}
    />
  );
};

export { ImageGrid };
