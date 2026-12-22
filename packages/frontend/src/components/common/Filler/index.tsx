import { HTMLAttributes } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

type Props = HTMLAttributes<HTMLDivElement>;

export const Filler = ({ className = '', ...props }: Props) => (
  <div className={classNames(styles.filler, className)} {...props} />
);
