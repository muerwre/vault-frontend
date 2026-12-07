import { FC, ReactNode } from 'react';

import classNames from 'classnames';

import { useColorFromString } from '~/hooks/color/useColorFromString';

import styles from './styles.module.scss';

interface Props {
  /** Picks the colour; the same text always gets the same one. */
  text: string;
  children?: ReactNode;
  className?: string;
}

/** A pill on a background coloured by its text. */
const ColorTag: FC<Props> = ({ text, children, className }) => {
  const backgroundColor = useColorFromString(text.toLowerCase());

  return (
    <span
      className={classNames(styles.tag, className)}
      style={{ backgroundColor }}
    >
      {children ?? text}
    </span>
  );
};

export { ColorTag };
