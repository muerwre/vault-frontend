import { useEffect } from 'react';

import type { IShelfBook } from '@vault/common/types';

type Listener =
  | { kind: 'changed'; book: IShelfBook }
  | { kind: 'deleted'; id: number };

const listeners = new Set<(event: Listener) => void>();

/** Tells every shelf list on the page that a book changed or went away. */
export const shelfEvents = {
  changed: (book: IShelfBook) =>
    listeners.forEach((listener) => listener({ kind: 'changed', book })),
  deleted: (id: number) =>
    listeners.forEach((listener) => listener({ kind: 'deleted', id })),
};

export const useShelfEvents = (
  onChanged: (book: IShelfBook) => void,
  onDeleted: (id: number) => void,
) =>
  useEffect(() => {
    const listener = (event: Listener) =>
      event.kind === 'changed' ? onChanged(event.book) : onDeleted(event.id);

    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }, [onChanged, onDeleted]);
