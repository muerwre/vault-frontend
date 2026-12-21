import { MouseEventHandler, PropsWithChildren } from 'react';

import ReactDOM from 'react-dom';

import styles from './styles.module.scss';

type Props = {
  onOverlayClick: MouseEventHandler;
};

const ModalWrapper = ({
  children,
  onOverlayClick,
}: PropsWithChildren<Props>) => {
  return ReactDOM.createPortal(
    <div className={styles.fixed}>
      <div className={styles.overlay} onClick={onOverlayClick} />
      <div className={styles.content}>{children}</div>
    </div>,
    document.body,
  );
};

export { ModalWrapper };
