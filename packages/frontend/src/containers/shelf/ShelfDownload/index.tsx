import { FC, FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import { SHELF_SEARCH_MIN_LENGTH } from '@vault/common/constants';
import type { IBookRelease, IBookSearchResult } from '@vault/common/types';
import { SearchIcon, XIcon } from 'lucide-react';
import { useRouter } from 'next/router';

import {
  apiCreateBookRequest,
  apiSearchBooks,
  apiUpdateBookRequest,
} from '~/api/shelf';
import { ColorTag } from '~/components/common/ColorTag';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { Button } from '~/components/input/Button';
import { InputText } from '~/components/input/InputText';
import { useRevalidateShelfRequests } from '~/hooks/shelf/useShelfRequests';
import {
  shelfSectionUrl,
  useShelfSection,
} from '~/hooks/shelf/useShelfSection';
import { getErrorMessage } from '~/utils/errors/getErrorMessage';
import { showErrorToast } from '~/utils/errors/showToast';
import { showToastSuccess } from '~/utils/toast';
import { formatFileSize } from '~/utils/uploader';

import styles from './styles.module.scss';

const queryParam = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? '';

/**
 * Searches the catalogs in place and queues the picked release. With
 * `?request=` it picks a new source for that request instead. Catalogs are
 * slow, so a search may take up to a minute.
 */
const ShelfDownload: FC = () => {
  const router = useRouter();
  const initialQuery = queryParam(router.query.q);
  const requestId = Number(queryParam(router.query.request)) || undefined;

  const [input, setInput] = useState(initialQuery);
  const [searched, setSearched] = useState(initialQuery);
  const [result, setResult] = useState<IBookSearchResult | null>(null);
  const [error, setError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isPicking, setIsPicking] = useState(false);

  const revalidateRequests = useRevalidateShelfRequests();
  const { setSection } = useShelfSection();

  // A "change source" link opened while this section is shown.
  useEffect(() => {
    setInput(initialQuery);
    setSearched(initialQuery);
  }, [initialQuery, requestId]);

  // Drops answers to searches that were replaced or outlived the section.
  const lastSearch = useRef(0);
  useEffect(() => () => void (lastSearch.current += 1), []);

  useEffect(() => {
    const id = ++lastSearch.current;

    setResult(null);
    setError('');

    if (searched.length < SHELF_SEARCH_MIN_LENGTH) {
      setIsSearching(false);
      return;
    }

    setIsSearching(true);

    apiSearchBooks(searched)
      .then((data) => id === lastSearch.current && setResult(data))
      .catch(
        (err) =>
          id === lastSearch.current &&
          setError(getErrorMessage(err) || err?.message || 'Поиск не удался'),
      )
      .finally(() => id === lastSearch.current && setIsSearching(false));
  }, [searched]);

  const trimmed = input.trim();
  const isValid = trimmed.length >= SHELF_SEARCH_MIN_LENGTH;

  const onSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();

      if (!isValid) {
        return;
      }

      // The same text searches again: catalogs that failed may answer now.
      setSearched(trimmed === searched ? `${trimmed} ` : trimmed);
    },
    [isValid, trimmed, searched],
  );

  const cancelChange = useCallback(
    () =>
      router.replace(shelfSectionUrl('download'), undefined, {
        shallow: true,
      }),
    [router],
  );

  const pick = useCallback(
    async (release: IBookRelease) => {
      try {
        setIsPicking(true);

        if (requestId) {
          await apiUpdateBookRequest(requestId, release.token);
        } else {
          await apiCreateBookRequest(searched.trim(), release.token);
        }

        showToastSuccess(
          requestId ? 'Источник изменён' : 'Книга поставлена в очередь',
        );
        void revalidateRequests();
        void setSection('mine');
      } catch (err) {
        showErrorToast(err);
      } finally {
        setIsPicking(false);
      }
    },
    [requestId, searched, revalidateRequests, setSection],
  );

  return (
    <div className={styles.wrap}>
      {requestId ? (
        <div className={styles.banner}>
          <span>Выбери новый источник для запроса «{initialQuery}»</span>

          <button
            type="button"
            className={styles.cancel}
            onClick={cancelChange}
            title="Отменить"
          >
            <XIcon size={16} />
          </button>
        </div>
      ) : (
        <div className={styles.hint}>
          Найди книгу по названию — она скачается из каталога и появится в
          разделе «Мои».
        </div>
      )}

      <form className={styles.row} onSubmit={onSubmit}>
        <div className={styles.input}>
          <InputText
            title="Название"
            value={input}
            handler={setInput}
            autoFocus
          />
        </div>

        <Button
          type="submit"
          iconLeft={<SearchIcon size={16} />}
          disabled={!isValid || isSearching}
        >
          Найти
        </Button>
      </form>

      {isSearching && (
        <div className={styles.loading}>
          <LoaderCircle size={32} />
          <div className={styles.muted}>
            Спрашиваем каталоги, это может занять до минуты
          </div>
        </div>
      )}

      {!!error && <div className={styles.error}>{error}</div>}

      {!!result && !result.releases.length && (
        <div className={styles.muted}>Ничего не нашлось</div>
      )}

      {!!result?.releases.length && (
        <div className={styles.list}>
          {result.releases.map((release) => (
            <button
              key={release.token}
              type="button"
              className={styles.release}
              onClick={() => pick(release)}
              disabled={isPicking}
            >
              <div className={styles.title}>{release.title}</div>

              {!!release.author && (
                <div className={styles.author}>{release.author}</div>
              )}

              <div className={styles.details}>
                <ColorTag text={release.format} />
                {!!release.language && <ColorTag text={release.language} />}
                <ColorTag text={release.fetcher_label} />
                {!!release.size && (
                  <span className={styles.size}>
                    {formatFileSize(release.size)}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {!!result?.errors.length && (
        <div className={styles.muted}>
          Не ответили:{' '}
          {result.errors
            .map((it) => `${it.fetcher_label} (${it.error})`)
            .join(', ')}
        </div>
      )}
    </div>
  );
};

export { ShelfDownload };
