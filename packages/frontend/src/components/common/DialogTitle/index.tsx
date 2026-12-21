import { PropsWithChildren, ReactNode } from 'react';

import styles from './styles.module.scss';

interface Props {
  children: ReactNode;
}

const DialogTitle = ({ children }: PropsWithChildren<Props>) => (
  <h2 className={styles.title}>{children}</h2>
);

export { DialogTitle };
