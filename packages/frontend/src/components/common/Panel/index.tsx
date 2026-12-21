import { HTMLAttributes, PropsWithChildren } from 'react';

import classNames from 'classnames';

import styles from './styles.module.scss';

type Props = HTMLAttributes<HTMLDivElement> & {
  seamless?: boolean;
  stretchy?: boolean;
};

const Panel = ({
  className,
  children,
  seamless,
  stretchy,
  ...props
}: PropsWithChildren<Props>) => (
  <div
    className={classNames(styles.panel, className, { seamless, stretchy })}
    {...props}
  >
    {children}
  </div>
);

export { Panel };
