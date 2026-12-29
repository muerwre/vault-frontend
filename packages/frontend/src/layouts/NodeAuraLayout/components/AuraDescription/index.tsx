import classNames from 'classnames';

import { IFile } from '~/types';

import styles from './styles.module.scss';

interface Props {
  images: IFile[];
  /** index of the photo shown now */
  current: number;
}

/**
 * The description of the photo behind the player, fading along with it. Hangs
 * below the closest positioned parent without taking any room there.
 */
const AuraDescription = ({ images, current }: Props) => (
  <>
    {images.map(
      ({ id, metadata }, index) =>
        !!metadata?.description && (
          <div
            key={id}
            className={classNames(styles.description, {
              [styles.active]: index === current,
            })}
            aria-hidden={index !== current}
          >
            {metadata.description}
          </div>
        ),
    )}
  </>
);

export { AuraDescription };
