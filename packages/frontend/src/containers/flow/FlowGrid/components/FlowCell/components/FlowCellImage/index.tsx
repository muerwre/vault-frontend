import { PropsWithChildren } from 'react';

import classNames from 'classnames';
import Image from 'next/legacy/image';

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
}: PropsWithChildren<Props>) => (
  <div className={classNames(styles.wrapper, className)}>
    <Image
      {...rest}
      src={src!}
      alt={alt ?? ''}
      placeholder="empty"
      layout="fill"
      objectFit="cover"
      loading="lazy"
    />
    {children}
  </div>
);

export { FlowCellImage };
