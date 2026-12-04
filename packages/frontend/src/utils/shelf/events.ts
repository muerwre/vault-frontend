import { useEffect } from 'react';

type Listener = { kind: 'changed' } | { kind: 'deleted'; id: number };

const listeners = new Set<(event: Listener) => void>();

/** Tells every shelf list on the page that books changed or one went away. */
export const shelfEvents = {
  changed: () => listeners.forEach((listener) => listener({ kind: 'changed' })),
  deleted: (id: number) =>
    listeners.forEach((listener) => listener({ kind: 'deleted', id })),
};

export const useShelfEvents = (
  onChanged: () => void,
  onDeleted: (id: number) => void,
) =>
  useEffect(() => {
    const listener = (event: Listener) =>
      event.kind === 'changed' ? onChanged() : onDeleted(event.id);

    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }, [onChanged, onDeleted]);
