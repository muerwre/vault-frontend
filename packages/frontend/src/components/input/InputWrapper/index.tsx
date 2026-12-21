import { PropsWithChildren } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

interface InputWrapperProps {
  title?: string;
  error?: string;
  focused: boolean;
  notEmpty: boolean;
  compact?: boolean;
}

const InputWrapper = ({
  children,
  notEmpty,
  title,
  focused,
  error,
  compact,
}: PropsWithChildren<InputWrapperProps>) => (
  <div
    className={classNames(styles.content, {
      [styles.has_error]: !!error,
      [styles.focused]: focused,
      [styles.not_empty]: notEmpty,
      [styles.compact]: compact,
    })}
  >
    {!!title && <div className={styles.title}>{title}</div>}
    {children}
    {!!error && <div className={styles.error}>{error}</div>}
  </div>
);

export { InputWrapper };
