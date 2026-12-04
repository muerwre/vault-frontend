import { FC, SyntheticEvent, useCallback } from 'react';

import classNames from 'classnames';
import { BookIcon, DownloadIcon, XIcon } from 'lucide-react';

import { ArcProgress } from '~/components/common/ArcProgress';
import { InputText } from '~/components/input/InputText';
import { imagePresets } from '~/constants/urls';
import { IFile } from '~/types';
import { getURL, getURLFromString } from '~/utils/dom';
import { documentDisplayName, formatFileSize } from '~/utils/uploader';

import styles from './styles.module.scss';

type Props = {
  /** An uploaded document; omitted while it is still uploading. */
  file?: IFile;
  /** Name shown while uploading. */
  name?: string;
  progress?: number;
  onDelete?: (id: IFile['id']) => void;
  /** Makes the card open the book rather than download it. */
  onOpen?: (file: IFile) => void;
  /** Makes title and author editable. */
  onChange?: (
    id: IFile['id'],
    changes: { document_title?: string; document_author?: string },
  ) => void;
};

/** A document attached to a comment: its cover, title and author, opening the book or downloading it. */
const DocumentCard: FC<Props> = ({
  file,
  name,
  progress,
  onDelete,
  onChange,
  onOpen,
}) => {
  const metadata = file?.metadata;
  const uploading = !file;
  const fileName = documentDisplayName(file?.name || name || '');
  const title = metadata?.document_title || fileName;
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

      if (file && onDelete) {
        onDelete(file.id);
      }
    },
    [file, onDelete],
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

  const content = (
    <>
      <div
        className={styles.cover}
        style={
          metadata?.dominant_color
            ? { backgroundColor: metadata.dominant_color }
            : undefined
        }
      >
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
            <div className={styles.title}>{title}</div>

            {!!metadata?.document_author && (
              <div className={styles.author}>{metadata.document_author}</div>
            )}
          </>
        )}

        {!!file && (
          <div className={styles.details}>
            {[format, formatFileSize(file.size)].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>

      {!!file && !!onDelete && (
        <button
          type="button"
          className={styles.delete}
          onMouseDown={onDeleteClick}
          onTouchStart={stopPropagation}
          onClick={onDeleteClick}
          aria-label="Удалить"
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

  if (onOpen) {
    return (
      <button
        type="button"
        className={classNames(styles.card, styles.link, styles.button)}
        onClick={() => onOpen(file)}
      >
        {content}
      </button>
    );
  }

  // Guests get documents without an address to download them from.
  if (!file.url) {
    return <div className={styles.card}>{content}</div>;
  }

  return (
    <a
      className={classNames(styles.card, styles.link)}
      href={getURL(file)}
      download={format ? `${title}.${format}` : file.name}
      target="_blank"
      rel="noopener noreferrer"
    >
      {content}
      <DownloadIcon size={16} className={styles.download} aria-hidden />
    </a>
  );
};

export { DocumentCard };
