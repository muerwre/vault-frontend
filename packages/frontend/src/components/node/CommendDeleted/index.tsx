import { useCallback } from 'react';

import { RotateCcwIcon } from 'lucide-react';

import { Button } from '~/components/input/Button';
import { IComment } from '~/types';

import styles from './styles.module.scss';

interface Props {
  id: IComment['id'];
  canRestore?: boolean;
  onDelete: (id: IComment['id'], isLocked: boolean) => void;
}

const CommendDeleted = ({ id, canRestore, onDelete }: Props) => {
  const onRestore = useCallback(() => onDelete(id, false), [id, onDelete]);

  return (
    <div className={styles.wrap}>
      <div>Комментарий удалён</div>
      {canRestore && (
        <Button
          size="mini"
          onClick={onRestore}
          color="link"
          iconLeft={<RotateCcwIcon size={20} />}
          className={styles.button}
        >
          Восстановить
        </Button>
      )}
    </div>
  );
};

export { CommendDeleted };
