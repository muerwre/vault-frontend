import classNames from 'classnames';

import styles from './styles.module.scss';

interface LoginStaticSceneProps {
  scene?: 'clouds' | 'nowhere';
}

const LoginStaticScene = ({ scene }: LoginStaticSceneProps) => (
  <div className={classNames(styles.scene, scene && styles[scene])} />
);

export { LoginStaticScene };
