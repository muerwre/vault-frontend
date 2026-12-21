import { PropsWithChildren } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

interface Props {
  className?: string;
}

const Container = ({ className, children }: PropsWithChildren<Props>) => (
  <div className={classNames(styles.container, className)}>{children}</div>
);

export { Container };
