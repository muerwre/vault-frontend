import { ImgHTMLAttributes } from 'react';

import Image from 'next/image';

// next/image takes numeric sizes only, unlike <img>.
interface NodeImageLazyProps
  extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'width' | 'height'> {
  width?: number;
  height?: number;
  color?: string;
  quality?: number;
  onLoad?: () => void;
}

/** Separates SVG-s and raster images to be used in NodeImageSwiperBlock */
const NodeImageLazy = ({
  src,
  color,
  onLoad,
  width,
  height,
  sizes,
  quality,
  ...rest
}: NodeImageLazyProps) => {
  if (src?.endsWith('svg')) {
    return (
      <img
        src={src}
        onLoad={onLoad}
        color={color}
        alt=""
        {...rest}
        loading="lazy"
      />
    );
  }

  if (!src) {
    return null;
  }

  return (
    <Image
      width={width}
      height={height}
      src={src}
      onLoadingComplete={onLoad}
      color={color}
      alt=""
      sizes={sizes}
      quality={quality}
      {...rest}
      placeholder="empty"
      loading="lazy"
    />
  );
};

export { NodeImageLazy };
