import classNames from 'classnames';
import Image from 'next/image';

import { useImageSkeleton } from '~/hooks/dom/useImageSkeleton';

interface Props {
  src: string;
  className?: string;
  /** the picture's main colour, for the skeleton */
  dominantColor?: string;
}

/** A slide's picture, with a skeleton until it loads. */
const HeroImage = ({ src, className, dominantColor }: Props) => {
  const {
    className: skeletonClass,
    style,
    ...handlers
  } = useImageSkeleton(dominantColor);

  return (
    <Image
      {...handlers}
      width={800}
      height={300}
      src={src}
      alt=""
      className={classNames(className, skeletonClass)}
      loading="lazy"
      style={{ objectFit: 'cover', ...style }}
    />
  );
};

export { HeroImage };
