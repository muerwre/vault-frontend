import { LoaderCircle } from '~/components/common/LoaderCircle';

import styles from './styles.module.scss';

interface Props {}

const ProfileLoader = () => {
  return (
    <div className={styles.loader}>
      <LoaderCircle size={40} />
    </div>
  );
};

export { ProfileLoader };
