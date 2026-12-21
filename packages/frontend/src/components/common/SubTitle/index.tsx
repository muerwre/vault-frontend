import { PropsWithChildren } from 'react';

import classNames from 'classnames';

import { Placeholder } from '~/components/placeholders/Placeholder';
import { DivProps } from '~/utils/types';

import styles from './styles.module.scss';

interface Props extends DivProps {
  isLoading?: boolean;
}

const SubTitle = ({
  isLoading,
  children,
  ...rest
}: PropsWithChildren<Props>) => (
  <div {...rest} className={classNames(styles.title, rest.className)}>
    <span className={styles.name}>
      <Placeholder active={isLoading} loading>
        {children}
      </Placeholder>
    </span>
  </div>
);

export { SubTitle };
