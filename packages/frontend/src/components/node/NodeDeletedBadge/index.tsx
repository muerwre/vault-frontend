import styles from './styles.module.scss';

interface Props {}

const NodeDeletedBadge = () => {
  return (
    <div className={styles.badge}>
      Эта ячейка заблокирована. Её не никто не увидит.
    </div>
  );
};

export { NodeDeletedBadge };
