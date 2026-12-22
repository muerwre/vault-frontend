import classNames from 'classnames';

import { SVGProps } from '~/utils/types';

import { LoaderCircleInner } from './components/LoaderCircleInner';
import styles from './styles.module.scss';

interface Props extends SVGProps {
  size?: number;
  className?: string;
}

export const LoaderCircle = ({ size = 24, className }: Props) => (
  <div className={classNames(styles.wrap, 'loader-circle', className)}>
    <LoaderCircleInner size={size} />
  </div>
);
