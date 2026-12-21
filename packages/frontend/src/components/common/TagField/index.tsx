import { HTMLAttributes, PropsWithChildren } from 'react';

import styles from './styles.module.scss';

type Props = HTMLAttributes<HTMLDivElement> & {};

const TagField = ({ children }: PropsWithChildren<Props>) => (
  <div className={styles.wrap}>{children}</div>
);

export { TagField };
