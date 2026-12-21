import { AllHTMLAttributes, PropsWithChildren } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

type Props = AllHTMLAttributes<HTMLDivElement> & { is_blurred: boolean };

export const BlurWrapper = ({
  children,
  is_blurred,
}: PropsWithChildren<Props>) => (
  <div className={classNames(styles.blur, { [styles.is_blurred]: is_blurred })}>
    {children}
  </div>
);
