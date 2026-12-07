import { FC, FormEvent, useCallback, useEffect, useRef, useState } from 'react';

import { SHELF_SEARCH_MIN_LENGTH } from '@vault/common/constants';
import type { IBookRelease, IBookSearchResult } from '@vault/common/types';
import classNames from 'classnames';
import { DownloadIcon, SearchIcon } from 'lucide-react';

import { apiDownloadBook, apiSearchBooks } from '~/api/shelf';
import { ColorTag } from '~/components/common/ColorTag';
import { Group } from '~/components/common/Group';
import { LoaderCircle } from '~/components/common/LoaderCircle';
import { Button } from '~/components/input/Button';
import { InputText } from '~/components/input/InputText';
import { getErrorMessage } from '~/utils/errors/getErrorMessage';
import { showErrorToast } from '~/utils/errors/showToast';
import { formatFileSize } from '~/utils/uploader';

import styles from './styles.module.scss';

/** Hands a downloaded file to the browser to save. */
const save = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

/**
 * Searches the catalogs and downloads a picked book through the backend,
 * which reaches catalogs members cannot. Catalogs are slow, so a search may
 * take up to a minute.
 */
const ShelfSearch: FC = () => {
  const [input, setInput] = useState('');
  const [searched, setSearched] = useState('');
  /** Bumped by every press, so the same text searches again. */
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<IBookSearchResult | null>(null);
  const [error, setError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  // Drops answers to searches that were replaced or outlived the page.
  const lastSearch = useRef(0);
  useEffect(() => () => void (lastSearch.current += 1), []);

  useEffect(() => {
    const id = ++lastSearch.current;

    setResult(null);
    setError('');

    if (searched.trim().length < SHELF_SEARCH_MIN_LENGTH) {
      setIsSearching(false);
      return;
    }

    setIsSearching(true);

    apiSearchBooks(searched.trim())
      .then((data) => id === lastSearch.current && setResult(data))
      .catch(
        (err) =>
          id === lastSearch.current &&
          setError(getErrorMessage(err) || err?.message || 'Поиск не удался'),
      )
      .finally(() => id === lastSearch.current && setIsSearching(false));
  }, [searched, attempt]);

  const trimmed = input.trim();
  const isValid = trimmed.length >= SHELF_SEARCH_MIN_LENGTH;

  const onSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();

      if (!isValid) {
        return;
      }

      // The same text searches again: catalogs that failed may answer now.
      setSearched(trimmed);
      setAttempt((it) => it + 1);
    },
    [isValid, trimmed],
  );

  const download = useCallback(async (release: IBookRelease) => {
    try {
      setDownloading(release.token);
      const { blob, fileName } = await apiDownloadBook(release.token);
      save(blob, fileName);
    } catch (err) {
      showErrorToast(err);
    } finally {
      setDownloading(null);
    }
  }, []);

  return (
    <div className={styles.wrap}>
      <form className={styles.row} onSubmit={onSubmit}>
        <div className={styles.input}>
          <InputText
            placeholder="Название или автор"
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
        <Group className={styles.loading}>
          <LoaderCircle size={32} />
          <div className={classNames(styles.muted)}>
            Ищем в пиратских бухтах,
            <br />
            это может занять до минуты.
          </div>
        </Group>
      )}

      {!!error && <div className={styles.error}>{error}</div>}

      {!!result && !result.releases.length && (
        <div className={styles.muted}>
          {result.errors.length
            ? 'Каталоги сейчас не отвечают, попробуй ещё раз'
            : 'Ничего не нашлось'}
        </div>
      )}

      {!!result?.releases.length && (
        <div className={styles.list}>
          {result.releases.map((release) => (
            <div key={release.token} className={styles.release}>
              <div className={styles.info}>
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
              </div>

              {release.download_url ? (
                // The catalog is reachable without a proxy: straight from it.
                <a
                  href={release.download_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                >
                  <Button
                    type="button"
                    color="primary"
                    iconLeft={<DownloadIcon size={16} />}
                    label="Скачать"
                  />
                </a>
              ) : (
                <Button
                  type="button"
                  color="primary"
                  iconLeft={<DownloadIcon size={16} />}
                  onClick={() => download(release)}
                  loading={downloading === release.token}
                  disabled={!!downloading}
                  label="Скачать"
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export { ShelfSearch };
