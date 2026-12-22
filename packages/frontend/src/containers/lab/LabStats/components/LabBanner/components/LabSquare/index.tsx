import { PropsWithChildren } from 'react';

import classNames from 'classnames';

import { DivProps } from '~/utils/types';

import styles from './styles.module.scss';

interface Props extends DivProps {}

const LabSquare = ({ children, ...rest }: PropsWithChildren<Props>) => (
  <div className={styles.square}>
    <div {...rest} className={classNames(styles.content, rest.className)}>
      {children}
    </div>
  </div>
);

export { LabSquare };
