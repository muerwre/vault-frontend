import {
  ChangeEvent,
  FC,
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { DOCUMENT_MIMES } from '@vault/common/constants';
import classNames from 'classnames';
import type {
  FoliateDataDetail,
  FoliateExternalLinkDetail,
  FoliateRelocateDetail,
  FoliateTocItem,
  View,
} from 'foliate-js/view.js';
import { ChevronLeftIcon, ChevronRightIcon, ListIcon } from 'lucide-react';

import { LoaderCircle } from '~/components/common/LoaderCircle';
import { useTheme } from '~/utils/providers/ThemeProvider';
import { readerPosition } from '~/utils/reader';

import { ReaderEngineProps } from '../types';

import { isSafeExternalLink, sanitizeBookData } from './sanitize';
import styles from './styles.module.scss';
import { foliateThemeCss } from './theme';

type Status = 'loading' | 'ready' | 'error';

const percent = new Intl.NumberFormat('ru', { style: 'percent' });

/** Wheel travel, in pixels, that turns a page. */
const WHEEL_DISTANCE = 40;

/** Quiet time, in ms, that ends a wheel gesture; one gesture turns one page. */
const WHEEL_GESTURE_GAP = 200;

/** Lays out the page: book text in columns of a readable width. */
const setLayout = (view: View) => {
  const { renderer } = view;

  renderer.setAttribute('flow', 'paginated');
  renderer.setAttribute('margin', '32px');
  renderer.setAttribute('gap', '6%');
  renderer.setAttribute('max-inline-size', '680px');
  renderer.setAttribute('max-column-count', '2');
};

/**
 * Gives the pages the site theme's colors. A plain method call on purpose: the
 * compiler drops `this` from an optional call in a chain like `a?.b.c?.()`.
 */
const applyTheme = (view: View | null) => {
  const renderer = view?.renderer;

  if (renderer && typeof renderer.setStyles === 'function') {
    renderer.setStyles(foliateThemeCss());
  }
};

/**
 * Closes a view at any stage of opening. foliate throws when closing a view
 * whose first page never rendered, which is the case while it is still
 * loading or after it failed to.
 */
const disposeView = (view: View) => {
  const book = view.book;

  try {
    view.close();
  } catch {
    // nothing was rendered yet
  }

  if (book && typeof book.destroy === 'function') {
    book.destroy();
  }

  view.remove();
};

/** Cleans every page of the book before it is rendered. */
const onBookData = (event: Event) => {
  const detail = (event as CustomEvent<FoliateDataDetail>).detail;
  const type = String(detail.type);

  detail.data = Promise.resolve(detail.data).then((data) =>
    sanitizeBookData(data, type),
  );
};

/** Opens a book's outside links in a tab of their own, with no way back. */
const onExternalLink = (event: Event) => {
  const { href } = (event as CustomEvent<FoliateExternalLinkDetail>).detail;

  event.preventDefault();

  if (isSafeExternalLink(href)) {
    window.open(href, '_blank', 'noopener,noreferrer');
  }
};

const tagOf = (target: EventTarget | null) =>
  (target as Element | null)?.tagName?.toUpperCase() ?? '';

/** EPUB and FictionBook through foliate-js, paginated like a book. */
const FoliateReader: FC<ReaderEngineProps> = ({
  file,
  format,
  url,
  onRequestClose,
}) => {
  const host = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const tocPanel = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View | null>(null);
  const { theme } = useTheme();

  const [status, setStatus] = useState<Status>('loading');
  const [toc, setToc] = useState<FoliateTocItem[]>([]);
  const [tocShown, setTocShown] = useState(false);
  const [fraction, setFraction] = useState(0);
  const [chapter, setChapter] = useState<string>();
  const [chapterHref, setChapterHref] = useState<string>();
  const [atStart, setAtStart] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [rtl, setRtl] = useState(false);

  const onRequestCloseRef = useRef(onRequestClose);

  onRequestCloseRef.current = onRequestClose;

  // Book pages live in frames, so keys pressed there never reach the page; each
  // page forwards them here, marked as coming from the book.
  const onKey = useRef<(event: KeyboardEvent, fromBook: boolean) => void>(
    () => {},
  );

  onKey.current = (event, fromBook) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey) {
      return;
    }

    if (event.metaKey) {
      return;
    }

    if (event.key === 'Escape') {
      if (tocShown) {
        setTocShown(false);
      } else if (fromBook) {
        onRequestCloseRef.current();
      } else {
        // left to the dialog
        return;
      }

      event.preventDefault();
      return;
    }

    const view = viewRef.current;
    const tag = tagOf(event.target);

    if (!view || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return;
    }

    // Space presses a focused control rather than turning the page.
    const onControl = tag === 'BUTTON' || tag === 'A';

    switch (event.key) {
      case 'ArrowLeft':
        view.goLeft();
        break;
      case 'ArrowRight':
        view.goRight();
        break;
      case 'PageUp':
        view.prev();
        break;
      case 'PageDown':
        view.next();
        break;
      case ' ':
        if (onControl) {
          return;
        }

        if (event.shiftKey) {
          view.prev();
        } else {
          view.next();
        }
        break;
      default:
        return;
    }

    event.preventDefault();
  };

  // One page per wheel gesture: a trackpad keeps sending events long after the
  // fingers stop, and each of them must not turn another page.
  const wheel = useRef({ travel: 0, last: 0, turned: false });

  const onWheel = useRef<(event: WheelEvent) => void>(() => {});

  onWheel.current = (event) => {
    const view = viewRef.current;

    if (!view || event.ctrlKey) {
      return;
    }

    if (
      event.target instanceof Node &&
      tocPanel.current?.contains(event.target)
    ) {
      return;
    }

    event.preventDefault();

    const state = wheel.current;
    // Not the event's timeStamp: each book page counts time from its own start.
    const now = Date.now();

    if (now - state.last > WHEEL_GESTURE_GAP) {
      state.travel = 0;
      state.turned = false;
    }

    state.last = now;

    if (state.turned) {
      return;
    }

    const delta =
      Math.abs(event.deltaY) >= Math.abs(event.deltaX)
        ? event.deltaY
        : event.deltaX;

    // Line and page modes count in lines and pages, not pixels.
    state.travel += event.deltaMode === 0 ? delta : delta * WHEEL_DISTANCE;

    if (Math.abs(state.travel) < WHEEL_DISTANCE) {
      return;
    }

    state.turned = true;

    if (state.travel > 0) {
      view.next();
    } else {
      view.prev();
    }
  };

  useEffect(() => {
    const element = page.current;
    const onKeyDown = (event: KeyboardEvent) => onKey.current(event, false);
    const onWheelEvent = (event: WheelEvent) => onWheel.current(event);

    // On the document, which hears a key before the window, where the dialog
    // listens: Escape closes the table of contents before the reader.
    document.addEventListener('keydown', onKeyDown);
    element?.addEventListener('wheel', onWheelEvent, { passive: false });

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      element?.removeEventListener('wheel', onWheelEvent);
    };
  }, []);

  // A layout effect, so the view is closed before React removes the dialog from
  // the page. foliate can only stop watching a page's size while its frame is
  // still attached; a frame detached first fires one last resize into a page
  // that is gone.
  useLayoutEffect(() => {
    const controller = new AbortController();
    let view: View | null = null;
    let cancelled = false;

    const onRelocate = (event: Event) => {
      if (cancelled) {
        return;
      }

      const detail = (event as CustomEvent<FoliateRelocateDetail>).detail;

      setFraction(detail.fraction ?? 0);

      if (view) {
        setAtStart(!!view.renderer.atStart);
        setAtEnd(!!view.renderer.atEnd);
        setRtl(view.book.dir === 'rtl');
      }
      setChapter(detail.tocItem?.label?.trim());
      setChapterHref(detail.tocItem?.href);

      if (detail.cfi) {
        readerPosition.set(file.id, detail.cfi);
      }
    };

    const onLoad = (event: Event) => {
      const { doc } = (event as CustomEvent<{ doc: Document }>).detail;

      doc.addEventListener('keydown', (it) => onKey.current(it, true));
      doc.addEventListener('wheel', (it) => onWheel.current(it), {
        passive: false,
      });
    };

    const open = async () => {
      setStatus('loading');

      try {
        // Loaded alongside the file.
        const engine = import('foliate-js/view.js');
        const response = await fetch(url, { signal: controller.signal });

        if (!response.ok) {
          throw new Error(`${response.status} ${response.statusText}`);
        }

        const blob = await response.blob();
        const { makeBook } = await engine;

        // foliate tells formats apart by name and type, which a stored file's
        // address doesn't carry.
        const source = new File([blob], `book.${format}`, {
          type: DOCUMENT_MIMES[format],
        });

        const book = await makeBook(source);

        if (book.transformTarget) {
          book.transformTarget.addEventListener('data', onBookData);
        }

        if (cancelled || !host.current) {
          if (typeof book.destroy === 'function') {
            book.destroy();
          }

          return;
        }

        view = document.createElement('foliate-view') as View;
        view.addEventListener('relocate', onRelocate);
        view.addEventListener('load', onLoad);
        view.addEventListener('external-link', onExternalLink);
        host.current.append(view);

        await view.open(book);

        // Closed while opening: the cleanup found nothing to close yet.
        if (cancelled) {
          disposeView(view);
          return;
        }

        setLayout(view);
        applyTheme(view);
        setToc(view.book.toc ?? []);

        await view.init({ lastLocation: readerPosition.get(file.id) });

        if (cancelled) {
          disposeView(view);
          return;
        }

        viewRef.current = view;
        setStatus('ready');
      } catch (error) {
        if (!cancelled) {
          console.warn('Failed to open book', error);
          setStatus('error');
        }
      }
    };

    open();

    return () => {
      cancelled = true;
      controller.abort();
      viewRef.current = null;

      if (view) {
        disposeView(view);
      }
    };
  }, [file.id, format, url]);

  // The theme is read when styles are set, so a switch needs them set again.
  useEffect(() => {
    if (status === 'ready') {
      applyTheme(viewRef.current);
    }
  }, [theme, status]);

  // Navigations run one at a time, the latest wanted position last: foliate
  // runs overlapping ones concurrently, and the one finishing last wins.
  const seek = useRef<{ busy: boolean; target: number | null }>({
    busy: false,
    target: null,
  });

  const seekTo = useCallback(async (value: number) => {
    const state = seek.current;

    state.target = value;

    if (state.busy) {
      return;
    }

    state.busy = true;

    while (state.target !== null) {
      const target = state.target;
      const view = viewRef.current;

      state.target = null;

      if (view) {
        try {
          await view.goToFraction(target);
        } catch {
          // stay where the book is
        }
      }
    }

    state.busy = false;
  }, []);

  const goLeft = useCallback(() => viewRef.current?.goLeft(), []);
  const goRight = useCallback(() => viewRef.current?.goRight(), []);
  const toggleToc = useCallback(() => setTocShown((it) => !it), []);
  const hideToc = useCallback(() => setTocShown(false), []);

  const goTo = useCallback((href: string) => {
    viewRef.current?.goTo(href);
    setTocShown(false);
  }, []);

  const onSlide = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(event.target.value);

      setFraction(value);
      seekTo(value);
    },
    [seekTo],
  );

  const renderToc = (items: FoliateTocItem[], depth = 0) =>
    items.map((item, index) => {
      const href = item.href;
      const label = item.label?.trim();
      const indent = { paddingLeft: 16 + depth * 16 };

      return (
        <Fragment key={`${depth}-${index}-${href}`}>
          {href ? (
            <button
              type="button"
              className={classNames(styles.tocItem, {
                [styles.current]: href === chapterHref,
              })}
              style={indent}
              onClick={() => goTo(href)}
            >
              {label}
            </button>
          ) : (
            <div className={styles.tocHeading} style={indent}>
              {label}
            </div>
          )}

          {!!item.subitems?.length && renderToc(item.subitems, depth + 1)}
        </Fragment>
      );
    });

  const ready = status === 'ready';

  return (
    <div className={styles.wrap}>
      <div ref={page} className={styles.page}>
        <div
          ref={host}
          className={classNames(styles.host, { [styles.hidden]: !ready })}
        />

        {status === 'loading' && (
          <div className={styles.overlay}>
            <LoaderCircle size={32} />
          </div>
        )}

        {status === 'error' && (
          <div className={styles.overlay}>
            Не получилось открыть книгу. Её можно скачать.
          </div>
        )}

        {ready && !(rtl ? atEnd : atStart) && (
          <button
            type="button"
            className={classNames(styles.turn, styles.left)}
            onClick={goLeft}
            aria-label="Назад"
          >
            <ChevronLeftIcon size={28} />
          </button>
        )}

        {ready && !(rtl ? atStart : atEnd) && (
          <button
            type="button"
            className={classNames(styles.turn, styles.right)}
            onClick={goRight}
            aria-label="Вперёд"
          >
            <ChevronRightIcon size={28} />
          </button>
        )}

        {tocShown && (
          <>
            <div className={styles.shade} onClick={hideToc} />

            <div ref={tocPanel} className={styles.toc}>
              {toc.length ? (
                renderToc(toc)
              ) : (
                <div className={styles.tocEmpty}>Оглавления нет</div>
              )}
            </div>
          </>
        )}
      </div>

      {ready && (
        <div className={styles.foot}>
          <button
            type="button"
            className={classNames(styles.button, {
              [styles.active]: tocShown,
            })}
            onClick={toggleToc}
            aria-label="Оглавление"
            title="Оглавление"
          >
            <ListIcon size={20} />
          </button>

          <div className={styles.progress}>
            <div className={styles.chapter}>{chapter}</div>

            <input
              className={styles.slider}
              type="range"
              min={0}
              max={1}
              step="any"
              value={fraction}
              onChange={onSlide}
              aria-label="Положение в книге"
            />
          </div>

          <div className={styles.percent}>{percent.format(fraction)}</div>
        </div>
      )}
    </div>
  );
};

export { FoliateReader };
