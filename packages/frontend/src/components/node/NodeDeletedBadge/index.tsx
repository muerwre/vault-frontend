import { RotateCcwIcon, Trash2Icon } from 'lucide-react';

import { Button } from '~/components/input/Button';

import styles from './styles.module.scss';

interface Props {
  onRestore: () => void;
  onDeleteForever: () => void;
}

/** Tops the comments of a deleted node, which only its author and admins see. */
const NodeDeletedBadge = ({ onRestore, onDeleteForever }: Props) => (
  <div className={styles.badge}>
    <div className={styles.text}>Пост скрыт, его никто не увидит</div>

    <div className={styles.buttons}>
      <Button
        size="mini"
        color="link"
        iconLeft={<Trash2Icon size={18} />}
        onClick={onDeleteForever}
      >
        Удалить навсегда
      </Button>

      <Button
        size="mini"
        color="danger"
        iconLeft={<RotateCcwIcon size={18} />}
        onClick={onRestore}
      >
        Восстановить
      </Button>
    </div>
  </div>
);

export { NodeDeletedBadge };
