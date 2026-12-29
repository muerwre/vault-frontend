import { ImgHTMLAttributes } from 'react';

import classNames from 'classnames';

import { useImageSkeleton } from '~/hooks/dom/useImageSkeleton';

interface Props extends ImgHTMLAttributes<HTMLImageElement> {
  /** the photo's main colour, for the skeleton */
  dominantColor?: string;
}

/** An image with a skeleton in its place until it loads. */
const SkeletonImage = ({
  dominantColor,
  className,
  style,
  alt = '',
  ...rest
}: Props) => {
  const skeleton = useImageSkeleton(dominantColor);

  return (
    <img
      {...rest}
      {...skeleton}
      alt={alt}
      className={classNames(className, skeleton.className)}
      style={{ ...style, ...skeleton.style }}
    />
  );
};

export { SkeletonImage };
