import {
  MouseEventHandler,
  PropsWithChildren,
  ReactChild,
  useContext,
  useEffect,
  useRef,
} from 'react';

import { clearAllBodyScrollLocks, disableBodyScroll } from 'body-scroll-lock';
import { XIcon } from 'lucide-react';

import { LoaderCircle } from '~/components/common/LoaderCircle';

import { DialogBackdropContext } from './context';
import styles from './styles.module.scss';

interface Props {
  children: ReactChild;
  header?: JSX.Element;
  footer?: JSX.Element;
  backdrop?: JSX.Element;
  size?: 'medium' | 'big';
  width?: number;
  error?: string;
  is_loading?: boolean;
  overlay?: JSX.Element | null;

  onOverlayClick?: MouseEventHandler<HTMLDivElement>;
  onRefCapture?: (ref: any) => void;
  onClose?: () => void;
}

const BetterScrollDialog = ({
  children,
  header,
  footer,
  backdrop,
  width = 600,
  error,
  onClose,
  is_loading,
  overlay = null,
}: PropsWithChildren<Props>) => {
  const ref = useRef(null);
  const sharedBackdrop = useContext(DialogBackdropContext);
  const shownBackdrop = backdrop ?? sharedBackdrop;

  useEffect(() => {
    disableBodyScroll(ref.current, { reserveScrollBarGap: true });

    return () => clearAllBodyScrollLocks();
  }, [ref]);

  return (
    <div className={styles.wrap} ref={ref}>
      {shownBackdrop && <div className={styles.backdrop}>{shownBackdrop}</div>}

      <div className={styles.container} style={{ maxWidth: width }}>
        {onClose && (
          <div className={styles.close} onClick={onClose}>
            <XIcon size={20} />
          </div>
        )}
        {header && <div className={styles.header}>{header}</div>}

        <div className={styles.body}>
          {children}
          {error && <div className={styles.error}>{error}</div>}
        </div>

        {!!is_loading && (
          <div className={styles.shade}>
            <LoaderCircle size={48} />
          </div>
        )}

        {overlay}

        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </div>
  );
};

export { BetterScrollDialog };
