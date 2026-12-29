import { PropsWithChildren } from 'react';

import classNames from 'classnames';
import Image from 'next/legacy/image';

import { useImageSkeleton } from '~/hooks/dom/useImageSkeleton';
import { IMGProps } from '~/utils/types';

import styles from './styles.module.scss';

// next/image takes numeric sizes only, unlike <img>.
interface Props extends Omit<IMGProps, 'width' | 'height'> {
  width?: number;
  height?: number;
}

const FlowCellImage = ({
  className,
  children,
  src,
  alt,
  ...rest
}: PropsWithChildren<Props>) => {
  // the skeleton takes its colour from the background in `style`
  const skeleton = useImageSkeleton();

  return (
    <div className={classNames(styles.wrapper, className)}>
      <Image
        {...rest}
        src={src!}
        className={skeleton.className}
        onLoadingComplete={skeleton.onLoad}
        onError={skeleton.onError}
        alt={alt ?? ''}
        placeholder="empty"
        layout="fill"
        objectFit="cover"
        loading="lazy"
      />
      {children}
    </div>
  );
};

export { FlowCellImage };
