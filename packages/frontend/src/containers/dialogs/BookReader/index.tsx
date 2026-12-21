import {
  CSSProperties,
  FC,
  MouseEvent,
  Suspense,
  useCallback,
  useEffect,
  useRef,
} from 'react';

import { disableBodyScroll, enableBodyScroll } from 'body-scroll-lock';
import classNames from 'classnames';
import { DownloadIcon, XIcon } from 'lucide-react';

import { LoaderCircle } from '~/components/common/LoaderCircle';
import { imagePresets } from '~/constants/urls';
import { IFile } from '~/types';
import { DialogComponentProps } from '~/types/modal';
import { getURL, getURLFromString } from '~/utils/dom';
import { readerEngineOf } from '~/utils/reader';
import { documentDisplayName } from '~/utils/uploader';

import { READER_ENGINES } from './engines';
import styles from './styles.module.scss';

interface Props extends DialogComponentProps {
  file: IFile;
}

/** Reads a document in place, with the engine its format calls for. */
const BookReader: FC<Props> = ({ file, onRequestClose }) => {
  const reader = useRef<HTMLDivElement>(null);
  const pressedOutside = useRef(false);

  // Keys go to the reader, not to whatever opened it; focus returns there on
  // close. The page behind stays put while the reader is open.
  useEffect(() => {
    const element = reader.current;
    const opener = document.activeElement;

    if (!element) {
      return;
    }

    element.focus({ preventScroll: true });
    disableBodyScroll(element, { reserveScrollBarGap: true });

    return () => {
      enableBodyScroll(element);

      if (opener instanceof HTMLElement) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  // An engine handles Escape first when it has something of its own to close.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onRequestClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onRequestClose]);

  // The modal's content layer lies over its overlay, so a click beside the
  // reader lands here. Only a click that also started here closes it: a drag
  // out of the reader ends with a click on this element too.
  const onOutsideMouseDown = useCallback((event: MouseEvent) => {
    pressedOutside.current = event.target === event.currentTarget;
  }, []);

  const onOutsideClick = useCallback(
    (event: MouseEvent) => {
      if (pressedOutside.current && event.target === event.currentTarget) {
        onRequestClose();
      }

      pressedOutside.current = false;
    },
    [onRequestClose],
  );

  const metadata = file.metadata;
  const format = metadata?.document_format;
  const engine = readerEngineOf(file);
  const Engine = engine ? READER_ENGINES[engine] : null;
  const title = metadata?.document_title || documentDisplayName(file.name);
  const url = getURL(file);
  // the preset the comment's card loads, so it is already cached
  const cover = metadata?.cover
    ? getURLFromString(metadata.cover, imagePresets['300'])
    : '';
  const backdropStyle = { backgroundImage: `url("${cover}")` } as CSSProperties;

  return (
    <div
      className={styles.outside}
      onMouseDown={onOutsideMouseDown}
      onClick={onOutsideClick}
    >
      {!!cover && <div className={styles.backdrop} style={backdropStyle} />}

      <div
        ref={reader}
        className={styles.reader}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className={styles.bar}>
          {!!cover && <img className={styles.cover} src={cover} alt="" />}

          <div className={styles.info}>
            <div className={styles.title}>{title}</div>

            {!!metadata?.document_author && (
              <div className={styles.author}>{metadata.document_author}</div>
            )}
          </div>

          {!!url && (
            <a
              className={classNames(styles.action, styles.download)}
              href={url}
              download={format ? `${title}.${format}` : file.name}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Скачать"
            >
              <DownloadIcon size={20} />
              <span className={styles.label}>Скачать</span>
            </a>
          )}

          <button
            type="button"
            className={styles.action}
            onClick={onRequestClose}
            aria-label="Закрыть"
            title="Закрыть"
          >
            <XIcon size={20} />
          </button>
        </div>

        <div className={styles.body}>
          {Engine && format && url ? (
            <Suspense fallback={<LoaderCircle size={32} />}>
              <Engine
                file={file}
                format={format}
                url={url}
                onRequestClose={onRequestClose}
              />
            </Suspense>
          ) : (
            <div className={styles.message}>
              {url
                ? 'Этот формат пока нельзя открыть, но его можно скачать'
                : 'Книга недоступна'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export { BookReader };
