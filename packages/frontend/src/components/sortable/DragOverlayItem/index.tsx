import { PropsWithChildren } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

interface DragOverlayItemProps {
  className?: string;
}

const DragOverlayItem = ({
  className,
  children,
}: PropsWithChildren<DragOverlayItemProps>) => (
  <div className={classNames(styles.overlay, className)}>{children}</div>
);

export { DragOverlayItem };
