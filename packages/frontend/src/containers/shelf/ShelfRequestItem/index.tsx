import { FC, useCallback, useState } from 'react';

import { BOOK_REQUEST_STATUSES } from '@vault/common/constants';
import type { IBookRequest } from '@vault/common/types';
import classNames from 'classnames';
import { RefreshCwIcon, RotateCcwIcon, XIcon } from 'lucide-react';

import { apiRetryBookRequest } from '~/api/shelf';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { Button } from '~/components/input/Button';
import { useShelfSection } from '~/hooks/shelf/useShelfSection';
import { showErrorToast } from '~/utils/errors/showToast';
import { formatFileSize } from '~/utils/uploader';

import styles from './styles.module.scss';

interface Props {
  request: IBookRequest;
  onDelete: (id: number) => Promise<void>;
  /** Refreshes the list after the request changed. */
  onChanged: () => Promise<unknown>;
}

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });

const statusText = (request: IBookRequest) => {
  switch (request.status) {
    case BOOK_REQUEST_STATUSES.PENDING:
      return request.next_attempt_at
        ? `Повтор в ${timeOf(request.next_attempt_at)}: ${request.error || 'ошибка'}`
        : 'В очереди';
    case BOOK_REQUEST_STATUSES.DOWNLOADING:
      return 'Скачивается';
    case BOOK_REQUEST_STATUSES.FAILED:
      return `Ошибка: ${request.error || 'неизвестная'}`;
    default:
      return 'Готово';
  }
};

/** A download request: what it fetches, how it goes, and ways to redo it. */
const ShelfRequestItem: FC<Props> = ({ request, onDelete, onChanged }) => {
  const [isDeleting, setIsDeleting] = useState(false);
  const { release, status } = request;

  const isFailed = status === BOOK_REQUEST_STATUSES.FAILED;
  const isDownloading = status === BOOK_REQUEST_STATUSES.DOWNLOADING;
  const canChange = status === BOOK_REQUEST_STATUSES.PENDING || isFailed;

  const { setSection } = useShelfSection();

  const changeSource = useCallback(
    () =>
      setSection('download', {
        q: request.query,
        request: String(request.id),
      }),
    [setSection, request.query, request.id],
  );

  const [isRetrying, setIsRetrying] = useState(false);

  const retry = useCallback(async () => {
    try {
      setIsRetrying(true);
      await apiRetryBookRequest(request.id);
      await onChanged();
    } catch (error) {
      showErrorToast(error);
    } finally {
      setIsRetrying(false);
    }
  }, [request.id, onChanged]);

  const remove = useCallback(async () => {
    try {
      setIsDeleting(true);
      await onDelete(request.id);
    } catch (error) {
      showErrorToast(error);
      setIsDeleting(false);
    }
  }, [onDelete, request.id]);

  return (
    <div className={styles.item}>
      <div className={styles.info}>
        <div className={styles.title}>
          {release.title}
          {!!release.author && (
            <span className={styles.author}> — {release.author}</span>
          )}
        </div>

        <div className={styles.details}>
          {[
            release.format,
            release.size ? formatFileSize(release.size) : null,
            release.fetcher_label,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>

        <div
          className={classNames(styles.status, {
            [styles.failed]: isFailed,
          })}
        >
          {isDownloading && <LoaderCircle size={12} />}
          {statusText(request)}
        </div>
      </div>

      <div className={styles.actions}>
        {isFailed && (
          <Button
            type="button"
            size="micro"
            color="gray"
            iconLeft={<RotateCcwIcon size={14} />}
            onClick={retry}
            disabled={isRetrying}
          >
            Повторить
          </Button>
        )}

        {canChange && (
          <Button
            type="button"
            size="micro"
            color="gray"
            iconLeft={<RefreshCwIcon size={14} />}
            onClick={changeSource}
          >
            Сменить источник
          </Button>
        )}

        {canChange && (
          <Button
            type="button"
            size="micro"
            color="gray"
            iconLeft={<XIcon size={14} />}
            onClick={remove}
            disabled={isDeleting}
            label="Удалить"
          />
        )}
      </div>
    </div>
  );
};

export { ShelfRequestItem };
