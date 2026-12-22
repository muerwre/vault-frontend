import { PropsWithChildren, ReactNode } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

interface InputRowProps {
  className?: string;
  input?: ReactNode;
}

const InputRow = ({
  children,
  input,
  className,
}: PropsWithChildren<InputRowProps>) => (
  <div className={classNames(styles.row, className)}>
    <div>{children}</div>
    {!!input && <div>{input}</div>}
  </div>
);

export { InputRow };
