import { CSSProperties, SyntheticEvent, useCallback } from 'react';

import classNames from 'classnames';
import { BookIcon, DownloadIcon, SearchIcon, XIcon } from 'lucide-react';

import { ArcProgress } from '~/components/common/ArcProgress';
import { InputText } from '~/components/input/InputText';
import { Dialog } from '~/constants/modal/dialog';
import { imagePresets } from '~/constants/urls';
import { useShowModal } from '~/hooks/modal/useShowModal';
import { IFile } from '~/types';
import { getURL, getURLFromString } from '~/utils/dom';
import { readerEngineOf } from '~/utils/reader';
import { documentDisplayName } from '~/utils/uploader';

import styles from './styles.module.scss';

type Props = {
  /** An uploaded document; omitted while it is still uploading. */
  file?: IFile;
  /** Name shown while uploading. */
  name?: string;
  progress?: number;
  onDelete?: (id: IFile['id']) => void;
  /** Stops the upload; for a document still uploading. */
  onCancel?: () => void;
  /** Makes title and author editable. */
  onChange?: (
    id: IFile['id'],
    changes: { document_title?: string; document_author?: string },
  ) => void;
};

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`;

/**
 * A document attached to a comment: its cover, title and author. A format the
 * reader handles opens in it; any other is a download.
 */
const DocumentCard = ({
  file,
  name,
  progress,
  onDelete,
  onCancel,
  onChange,
}: Props) => {
  const metadata = file?.metadata;
  const uploading = !file;
  const fileName = documentDisplayName(file?.name || name || '');
  // A guest gets no file name to fall back on.
  const title = metadata?.document_title || fileName || 'Без названия';
  const format = metadata?.document_format;

  // Inside a sortable list a press starts a drag, so controls act on press and
  // keep it to themselves.
  const stopPropagation = useCallback(
    (event: SyntheticEvent) => event.stopPropagation(),
    [],
  );

  const onDeleteClick = useCallback(
    (event: SyntheticEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (file) {
        onDelete?.(file.id);
      } else {
        onCancel?.();
      }
    },
    [file, onDelete, onCancel],
  );

  const onTitleChange = useCallback(
    (value: string) => file && onChange?.(file.id, { document_title: value }),
    [file, onChange],
  );

  const onAuthorChange = useCallback(
    (value: string) => file && onChange?.(file.id, { document_author: value }),
    [file, onChange],
  );

  const editable = !!file && !!onChange;

  // Guests get documents without their address: what's shown is only what a
  // reference to a book would carry, without anything about a stored file.
  const guest = !!file && !file.url && !editable && !onDelete;
  const showReader = useShowModal(Dialog.BookReader);
  const openReader = useCallback(
    () => file && showReader({ file }),
    [file, showReader],
  );

  // The cover's own proportions set its width and its main color fills it
  // while the image loads; see `.cover`.
  const coverStyle = {
    '--cover-color': metadata?.dominant_color,
    '--cover-ratio':
      metadata?.cover && metadata.width && metadata.height
        ? metadata.width / metadata.height
        : undefined,
  } as CSSProperties;

  const content = (
    <>
      <div className={styles.cover} style={coverStyle}>
        {uploading && <ArcProgress size={40} progress={progress} />}

        {!uploading && metadata?.cover && (
          <img
            src={getURLFromString(metadata.cover, imagePresets['300'])}
            alt={title}
            loading="lazy"
          />
        )}

        {!uploading && !metadata?.cover && <BookIcon size={28} />}
      </div>

      <div className={styles.info}>
        {editable ? (
          <>
            <InputText
              value={metadata?.document_title ?? ''}
              handler={onTitleChange}
              placeholder={fileName}
              maxLength={255}
              variant="compact"
              onMouseDown={stopPropagation}
              onTouchStart={stopPropagation}
            />
            <InputText
              value={metadata?.document_author ?? ''}
              handler={onAuthorChange}
              placeholder="Автор"
              maxLength={255}
              variant="compact"
              onMouseDown={stopPropagation}
              onTouchStart={stopPropagation}
            />
          </>
        ) : (
          <>
            <div
              className={classNames(styles.title, {
                [styles.titleSingle]: !!file && !guest,
              })}
            >
              {title}
            </div>

            {!!metadata?.document_author && (
              <div className={styles.author}>{metadata.document_author}</div>
            )}
          </>
        )}

        {!!file && !guest && (
          <div className={styles.details}>
            {[format, formatSize(file.size)].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>

      {!!(file ? onDelete : onCancel) && (
        <button
          type="button"
          className={styles.delete}
          onMouseDown={onDeleteClick}
          onTouchStart={stopPropagation}
          onClick={onDeleteClick}
          aria-label={file ? 'Удалить' : 'Отменить загрузку'}
        >
          <XIcon size={16} />
        </button>
      )}
    </>
  );

  if (!file || onDelete || onChange) {
    return (
      <div
        className={classNames(styles.card, { [styles.uploading]: uploading })}
      >
        {content}
      </div>
    );
  }

  if (guest) {
    const query = [
      metadata?.document_title || fileName,
      metadata?.document_author,
    ]
      .filter(Boolean)
      .join(' ');

    return (
      <a
        className={classNames(styles.card, styles.link)}
        href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
        target="_blank"
        rel="noopener noreferrer"
        title="Найти в Google"
      >
        {content}
        <SearchIcon size={16} className={styles.download} aria-hidden />
      </a>
    );
  }

  const href = getURL(file);
  const download = format ? `${title}.${format}` : file.name;

  // A button stretched over the card opens the reader; the download link sits
  // beside it rather than inside, so each stays a control of its own.
  if (readerEngineOf(file)) {
    return (
      <div className={classNames(styles.card, styles.link, styles.readable)}>
        <button
          type="button"
          className={styles.open}
          onClick={openReader}
          aria-label={`Читать: ${title}`}
          title="Читать"
        />
        {content}
        <a
          className={styles.edgeLink}
          href={href}
          download={download}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Скачать"
          title="Скачать"
        >
          <DownloadIcon size={18} />
        </a>
      </div>
    );
  }

  return (
    <a
      className={classNames(styles.card, styles.link)}
      href={href}
      download={download}
      target="_blank"
      rel="noopener noreferrer"
    >
      {content}
      <DownloadIcon size={16} className={styles.download} aria-hidden />
    </a>
  );
};

export { DocumentCard };
