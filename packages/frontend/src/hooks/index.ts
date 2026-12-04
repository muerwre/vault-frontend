import { useCallback, useEffect } from 'react';

export const useCloseOnEscape = (
  onRequestClose?: () => void,
  ignoreInputs = false,
) => {
  const onEscape = useCallback(
    (event) => {
      if (event.key !== 'Escape' || !onRequestClose) return;
      if (
        !ignoreInputs &&
        (event.target.tagName === 'INPUT' ||
          event.target.tagName === 'TEXTAREA')
      )
        return;

      onRequestClose();
    },
    [ignoreInputs, onRequestClose],
  );

  useEffect(() => {
    document.addEventListener('keyup', onEscape);

    return () => {
      document.removeEventListener('keyup', onEscape);
    };
  }, [onEscape]);
};

export const useDelayedReady = (
  setReady: (val: boolean) => void,
  delay: number = 500,
) => {
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), delay);

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [delay, setReady]);
};
