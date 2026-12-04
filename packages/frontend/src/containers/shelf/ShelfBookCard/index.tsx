import { FC, useCallback } from 'react';

import type { IShelfBook } from '@vault/common/types';
import { BookIcon } from 'lucide-react';

import { SidebarName } from '~/constants/sidebar';
import { imagePresets } from '~/constants/urls';
import { getURLFromString } from '~/utils/dom';
import { useSidebar } from '~/utils/providers/SidebarProvider';
import { bookFormat, bookTitle } from '~/utils/shelf';

import styles from './styles.module.scss';

interface Props {
  book: IShelfBook;
}

/** A book on the shelf grid; opens the book in the sidebar. */
const ShelfBookCard: FC<Props> = ({ book }) => {
  const { open } = useSidebar();
  const title = bookTitle(book);
  const format = bookFormat(book);

  const onClick = useCallback(
    () => open(SidebarName.ShelfBook, { document: String(book.file.id) }),
    [open, book.file.id],
  );

  return (
    <button type="button" className={styles.card} onClick={onClick}>
      <div className={styles.cover}>
        {book.cover ? (
          <img
            src={getURLFromString(book.cover, imagePresets['300'])}
            alt={title}
            loading="lazy"
          />
        ) : (
          <BookIcon size={40} />
        )}
      </div>

      <div className={styles.info}>
        <div className={styles.title}>{title}</div>
        {!!book.author && <div className={styles.author}>{book.author}</div>}
        {!!format && <div className={styles.details}>{format}</div>}
      </div>
    </button>
  );
};

export { ShelfBookCard };
