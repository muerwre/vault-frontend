import { ChangeEvent, FC, FormEvent, useCallback, useState } from 'react';

import type { IDocument, IDocumentPatch } from '@vault/common/types';
import {
  BookCheckIcon,
  BookIcon,
  BookPlusIcon,
  DownloadIcon,
  ImagePlusIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from 'lucide-react';

import {
  apiDeleteShelfBook,
  apiGetDocument,
  apiShelveDocument,
  apiUpdateDocument,
  apiUpdateShelfBook,
} from '~/api/shelf';
import { apiUploadFile } from '~/api/uploads';
import { ColorTag } from '~/components/common/ColorTag';
import { Button } from '~/components/input/Button';
import { InputText } from '~/components/input/InputText';
import { Textarea } from '~/components/input/Textarea';
import { UploadTarget, UploadType } from '~/constants/uploads';
import { imagePresets } from '~/constants/urls';
import { Tags } from '~/containers/tags/Tags';
import { useConfirmation } from '~/hooks/dom/useConfirmation';
import { GENRE_SUGGESTIONS } from '~/hooks/shelf/genreSuggestions';
import { ITag } from '~/types';
import { getURL, getURLFromString } from '~/utils/dom';
import { showErrorToast } from '~/utils/errors/showToast';
import { showToastSuccess } from '~/utils/toast';
import { formatFileSize } from '~/utils/uploader';

import styles from './styles.module.scss';

interface Props {
  document: IDocument;
  onChange: (document: IDocument) => void;
  /** A shelf book was deleted; its own id. */
  onDelete: (bookId: number) => void;
  /** Shows another document, as after taking a copy onto the shelf. */
  onOpen: (id: number) => void;
  /** Called once the book is deleted, to leave the view. */
  onRequestClose: () => void;
}

/** Genres as tags; negative ids, since they are not site tags. */
const asTags = (genres: string[]): ITag[] =>
  genres.map((title, index) => ({ ID: -(index + 1), title }) as ITag);

/** A cover picked in the dialog; `id: null` drops the uploaded one. */
type CoverChange = { id: number; url: string } | { id: null; url: null };

/**
 * A document, from the shelf or a comment: its cover, details and download.
 * Its uploader edits the details; a shelf book's owner also publishes it,
 * sets its cover and deletes it; anyone may take a comment's book to their
 * shelf.
 */
const ShelfBookView: FC<Props> = ({
  document: initial,
  onChange,
  onDelete,
  onOpen,
  onRequestClose,
}) => {
  const confirm = useConfirmation();
  const [book, setBook] = useState(initial);
  const canEdit = book.can_edit;
  const shelf = book.shelf;
  const isShelfOwner = !!shelf?.is_owner;
  const [title, setTitle] = useState(initial.title);
  const [author, setAuthor] = useState(initial.author);
  const [description, setDescription] = useState(initial.description);
  const [year, setYear] = useState(initial.year);
  const [language, setLanguage] = useState(initial.language);
  const [genres, setGenres] = useState(initial.genres);
  const [cover, setCover] = useState<CoverChange | undefined>(undefined);
  const [isUploading, setIsUploading] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const format = book.format;
  const coverUrl =
    cover === undefined
      ? book.cover && getURLFromString(book.cover, imagePresets['600'])
      : cover.url;
  const hasCustomCover =
    cover === undefined ? !!shelf?.has_custom_cover : !!cover.id;

  const changed = useCallback(
    (next: IDocument) => {
      setBook(next);
      onChange(next);
    },
    [onChange],
  );

  const togglePublic = useCallback(
    async (isPublic: boolean) => {
      if (!shelf) return;

      try {
        setIsBusy(true);
        await apiUpdateShelfBook(shelf.book_id, { is_public: isPublic });
        changed({ ...book, shelf: { ...shelf, is_public: isPublic } });
      } catch (error) {
        showErrorToast(error);
      } finally {
        setIsBusy(false);
      }
    },
    [book, shelf, changed],
  );

  const shelve = useCallback(async () => {
    try {
      setIsBusy(true);
      const { document: copy } = await apiShelveDocument(book.id);
      showToastSuccess('Книга на твоей полке');
      onChange(copy);
      onOpen(copy.id);
    } catch (error) {
      showErrorToast(error);
      setIsBusy(false);
    }
  }, [book.id, onChange, onOpen]);

  const onCoverInput = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';

      if (!file) return;

      try {
        setIsUploading(true);
        const uploaded = await apiUploadFile({
          file,
          target: UploadTarget.Nodes,
          type: UploadType.Image,
          onProgress: () => {},
        });
        setCover({
          id: uploaded.id,
          url: getURL(uploaded, imagePresets['600']),
        });
      } catch (error) {
        showErrorToast(error);
      } finally {
        setIsUploading(false);
      }
    },
    [],
  );

  const removeGenre = useCallback(
    (id: ITag['ID']) =>
      setGenres((current) => current.filter((_, index) => -(index + 1) !== id)),
    [],
  );

  const dropCover = useCallback(() => setCover({ id: null, url: null }), []);

  const patch: IDocumentPatch = {};
  if (title.trim() !== book.title) patch.title = title.trim();
  if (author.trim() !== book.author) patch.author = author.trim();
  if (description.trim() !== book.description)
    patch.description = description.trim();
  if (year.trim() !== book.year) patch.year = year.trim();
  if (language.trim().toLowerCase() !== book.language)
    patch.language = language.trim().toLowerCase();
  if (genres.join('\n') !== book.genres.join('\n')) patch.genres = genres;
  const isDirty = Object.keys(patch).length > 0 || cover !== undefined;

  const onSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();

      if (!isDirty) return;

      try {
        setIsBusy(true);

        // Details first: they are the ones that can be refused, and a
        // refused save should change nothing.
        if (Object.keys(patch).length) {
          await apiUpdateDocument(book.id, patch);
        }

        if (cover !== undefined && shelf) {
          await apiUpdateShelfBook(shelf.book_id, { cover_id: cover.id });
        }

        const next = (await apiGetDocument(book.id)).document;

        changed(next);
        setTitle(next.title);
        setAuthor(next.author);
        setDescription(next.description);
        setYear(next.year);
        setLanguage(next.language);
        setGenres(next.genres);
        setCover(undefined);
      } catch (error) {
        showErrorToast(error);
      } finally {
        setIsBusy(false);
      }
    },
    // `patch` is rebuilt from these on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      isDirty,
      shelf,
      book.id,
      title,
      author,
      description,
      year,
      language,
      genres,
      cover,
      changed,
    ],
  );

  const remove = useCallback(
    () =>
      confirm(`Удалить «${book.title}» с полки?`, async () => {
        if (!shelf) return;

        try {
          setIsBusy(true);
          await apiDeleteShelfBook(shelf.book_id);
          onDelete(shelf.book_id);
          onRequestClose();
        } catch (error) {
          showErrorToast(error);
          setIsBusy(false);
        }
      }),
    [confirm, book.title, shelf, onDelete, onRequestClose],
  );

  const save = (canEdit || isShelfOwner) && isDirty && (
    <div className={styles.footer}>
      <Button type="submit" stretchy disabled={isUploading || isBusy}>
        Сохранить
      </Button>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <div className={styles.wrap}>
        <div className={styles.side}>
          <div className={styles.cover}>
            {coverUrl ? <img src={coverUrl} alt="" /> : <BookIcon size={48} />}

            {isShelfOwner && (
              <div className={styles.cover_actions}>
                <label className={styles.cover_action} title="Сменить обложку">
                  <ImagePlusIcon size={16} />
                  {!isUploading && (
                    <input
                      type="file"
                      accept="image/*"
                      onInput={onCoverInput}
                    />
                  )}
                </label>

                {hasCustomCover && (
                  <button
                    type="button"
                    className={styles.cover_action}
                    onClick={dropCover}
                    title="Вернуть обложку из книги"
                  >
                    <XIcon size={16} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={styles.actions}>
            {isShelfOwner && (
              <Button
                type="button"
                color="gray"
                iconLeft={<TrashIcon size={18} />}
                onClick={remove}
                disabled={isBusy}
                label="Удалить с полки"
              />
            )}

            <div className={styles.download}>
              {!!format && (
                <ColorTag text={format}>
                  {format} · {formatFileSize(book.size)}
                </ColorTag>
              )}

              <a
                className={styles.action}
                href={getURLFromString(book.url)}
                download={format ? `${book.title}.${format}` : undefined}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button
                  type="button"
                  color="primary"
                  iconLeft={<DownloadIcon size={16} />}
                  stretchy
                >
                  Скачать
                </Button>
              </a>
            </div>

            {isShelfOwner && !!shelf && (
              <Button
                type="button"
                color={shelf.is_public ? 'danger' : 'gray'}
                iconLeft={
                  shelf.is_public ? (
                    <UsersIcon size={18} />
                  ) : (
                    <UserIcon size={18} />
                  )
                }
                onClick={() => togglePublic(!shelf.is_public)}
                disabled={isBusy}
                label={
                  shelf.is_public
                    ? 'Опубликована: видна всем на полке. Нажми, чтобы скрыть'
                    : 'Видна только тебе. Нажми, чтобы опубликовать'
                }
              />
            )}

            {book.can_shelve && (
              <Button
                type="button"
                color="gray"
                iconLeft={<BookPlusIcon size={18} />}
                onClick={shelve}
                disabled={isBusy}
              >
                На полку
              </Button>
            )}

            {!shelf && !!book.shelf_copy_id && (
              <Button
                type="button"
                color="gray"
                iconLeft={<BookCheckIcon size={18} />}
                onClick={() => onOpen(book.shelf_copy_id!)}
                label="Открыть свою копию"
              >
                На полке
              </Button>
            )}
          </div>
        </div>

        <div className={styles.main}>
          {canEdit ? (
            <>
              <InputText
                title="Название"
                value={title}
                handler={setTitle}
                maxLength={255}
              />
              <InputText
                title="Автор"
                value={author}
                handler={setAuthor}
                maxLength={255}
              />

              <div className={styles.row}>
                <InputText
                  title="Год"
                  value={year}
                  handler={setYear}
                  maxLength={4}
                  inputMode="numeric"
                />
                <InputText
                  title="Язык"
                  value={language}
                  handler={setLanguage}
                  maxLength={8}
                />
              </div>

              <div className={styles.genres}>
                <Tags
                  tags={asTags(genres)}
                  editable
                  deletable
                  suggestions={GENRE_SUGGESTIONS}
                  lowercase={false}
                  maxLength={64}
                  placeholder="Добавить жанр"
                  onTagsChange={setGenres}
                  onTagDelete={removeGenre}
                />
              </div>

              <Textarea
                title="Описание"
                value={description}
                handler={setDescription}
                minRows={3}
                maxLength={4000}
                className={styles.description_input}
              />
            </>
          ) : (
            <>
              <h2 className={styles.title}>{book.title}</h2>
              {!!book.author && (
                <div className={styles.author}>{book.author}</div>
              )}
            </>
          )}

          {!canEdit && (!!book.year || !!book.language) && (
            <div className={styles.tags}>
              {!!book.year && <ColorTag text={book.year} />}
              {!!book.language && <ColorTag text={book.language} />}
            </div>
          )}

          {!canEdit && !!book.genres.length && (
            <div className={styles.genres}>
              <Tags tags={asTags(book.genres)} />
            </div>
          )}

          {!canEdit && !!book.description && (
            <div className={styles.description}>{book.description}</div>
          )}

          {book.user.id !== 0 && !canEdit && (
            <div className={styles.owner}>~{book.user.username}</div>
          )}
        </div>
      </div>

      {save}
    </form>
  );
};

export { ShelfBookView };
