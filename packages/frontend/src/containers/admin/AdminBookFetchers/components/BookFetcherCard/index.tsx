import { FC, FormEvent, useCallback, useState } from 'react';

import type {
  IBookFetcher,
  IBookFetcherPatch,
  IBookFetcherTestResult,
} from '@vault/common/types';
import classNames from 'classnames';
import { XIcon } from 'lucide-react';

import { apiTestBookFetcher, apiUpdateBookFetcher } from '~/api/admin';
import { Button } from '~/components/input/Button';
import { InputText } from '~/components/input/InputText';
import { Toggle } from '~/components/input/Toggle';
import { showErrorToast } from '~/utils/errors/showToast';
import { showToastSuccess } from '~/utils/toast';

import styles from './styles.module.scss';

interface Props {
  fetcher: IBookFetcher;
  onSaved: (fetcher: IBookFetcher) => void;
}

interface FormState {
  enabled: boolean;
  addresses: string;
  proxyUrl: string;
  /** Typed in; empty leaves the stored one as is. */
  credential: string;
  clearCredential: boolean;
  settings: Record<string, string | boolean>;
}

const toForm = (fetcher: IBookFetcher): FormState => ({
  enabled: fetcher.enabled,
  addresses: fetcher.addresses.join(', '),
  proxyUrl: fetcher.proxy_url,
  credential: '',
  clearCredential: false,
  settings: Object.fromEntries(
    fetcher.fields.map((field) => [
      field.key,
      fetcher.settings[field.key] ?? field.default,
    ]),
  ),
});

const parseAddresses = (value: string, multiple: boolean) =>
  (multiple ? value.split(',') : [value])
    .map((it) => it.trim())
    .filter(Boolean);

/** One catalog's settings, with saving and a connection check. */
const BookFetcherCard: FC<Props> = ({ fetcher, onSaved }) => {
  const [form, setForm] = useState<FormState>(() => toForm(fetcher));
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [test, setTest] = useState<IBookFetcherTestResult | null>(null);

  const set = useCallback(
    <K extends keyof FormState>(key: K) =>
      (value: FormState[K]) =>
        setForm((prev) => ({ ...prev, [key]: value })),
    [],
  );

  const setSetting = useCallback(
    (key: string) => (value: string | boolean) =>
      setForm((prev) => ({
        ...prev,
        settings: { ...prev.settings, [key]: value },
      })),
    [],
  );

  const setCredential = useCallback(
    (value: string) =>
      setForm((prev) => ({
        ...prev,
        credential: value,
        clearCredential: false,
      })),
    [],
  );

  const clearCredential = useCallback(
    () =>
      setForm((prev) => ({ ...prev, credential: '', clearCredential: true })),
    [],
  );

  const onSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();

      const patch: IBookFetcherPatch = {
        enabled: form.enabled,
        addresses: parseAddresses(form.addresses, fetcher.multiple_addresses),
        proxy_url: form.proxyUrl.trim(),
        settings: form.settings,
      };

      if (fetcher.uses_credential && form.credential) {
        patch.credential = form.credential;
      } else if (fetcher.uses_credential && form.clearCredential) {
        patch.credential = '';
      }

      try {
        setIsSaving(true);
        const result = await apiUpdateBookFetcher(fetcher.type, patch);
        onSaved(result.fetcher);
        setForm(toForm(result.fetcher));
        showToastSuccess(`${fetcher.label}: сохранено`);
      } catch (error) {
        showErrorToast(error);
      } finally {
        setIsSaving(false);
      }
    },
    [form, fetcher, onSaved],
  );

  const runTest = useCallback(async () => {
    try {
      setIsTesting(true);
      setTest(null);
      setTest(await apiTestBookFetcher(fetcher.type));
    } catch (error) {
      showErrorToast(error);
    } finally {
      setIsTesting(false);
    }
  }, [fetcher.type]);

  return (
    <form className={styles.card} onSubmit={onSubmit}>
      <div className={styles.head}>
        <Toggle value={form.enabled} handler={set('enabled')} />
        <h3 className={styles.title}>{fetcher.label}</h3>

        {fetcher.available !== null && (
          <span
            className={classNames(styles.availability, {
              [styles.down]: !fetcher.available,
            })}
            title={
              fetcher.checked_at
                ? `Проверено ${new Date(fetcher.checked_at).toLocaleString('ru-RU')}`
                : undefined
            }
          >
            {fetcher.available ? 'отвечает' : 'не отвечает'}
          </span>
        )}
      </div>

      <div className={styles.field}>
        <InputText
          title={fetcher.multiple_addresses ? 'Адреса, через запятую' : 'Адрес'}
          value={form.addresses}
          handler={set('addresses')}
        />

        {!!fetcher.address_hint && (
          <div className={styles.hint}>{fetcher.address_hint}</div>
        )}

        {!!fetcher.last_working_address && (
          <div className={styles.hint}>
            Последний рабочий: {fetcher.last_working_address}
          </div>
        )}
      </div>

      <div className={styles.field}>
        <InputText
          title="Прокси"
          value={form.proxyUrl}
          handler={set('proxyUrl')}
          placeholder="http(s)://, socks5://"
        />
        <div className={styles.hint}>
          http(s)://host:port или socks5://host:port; пусто — без прокси
        </div>
      </div>

      {fetcher.uses_credential && (
        <div className={styles.field}>
          <div className={styles.row}>
            <div className={styles.grow}>
              <InputText
                title="Ключ доступа"
                type="password"
                value={form.credential}
                handler={setCredential}
                placeholder={
                  fetcher.has_credential && !form.clearCredential
                    ? 'задан'
                    : 'не задан'
                }
                autoComplete="off"
              />
            </div>

            {fetcher.has_credential && (
              <Button
                type="button"
                size="small"
                color="gray"
                iconLeft={<XIcon size={14} />}
                onClick={clearCredential}
                disabled={form.clearCredential}
              >
                Очистить
              </Button>
            )}
          </div>

          <div className={styles.hint}>
            {form.clearCredential
              ? 'Ключ будет удалён при сохранении'
              : 'Пусто — оставить как есть'}
          </div>
        </div>
      )}

      {fetcher.fields.map((field) =>
        field.type === 'boolean' ? (
          <label key={field.key} className={styles.switch}>
            <Toggle
              value={!!form.settings[field.key]}
              handler={setSetting(field.key)}
            />
            <span>
              {field.label}
              {!!field.hint && (
                <span className={styles.hint}> — {field.hint}</span>
              )}
            </span>
          </label>
        ) : (
          <div key={field.key} className={styles.field}>
            <InputText
              title={field.label}
              value={String(form.settings[field.key] ?? '')}
              handler={setSetting(field.key)}
            />
            {!!field.hint && <div className={styles.hint}>{field.hint}</div>}
          </div>
        ),
      )}

      <div className={styles.actions}>
        <Button
          type="submit"
          size="small"
          loading={isSaving}
          disabled={isSaving}
        >
          Сохранить
        </Button>

        <Button
          type="button"
          size="small"
          color="gray"
          onClick={runTest}
          loading={isTesting}
          disabled={isTesting}
        >
          Проверить
        </Button>

        <div className={styles.hint}>Проверяются сохранённые настройки</div>
      </div>

      {!!test && (
        <ul className={styles.results}>
          {test.results.map((result) => (
            <li
              key={result.address}
              className={classNames(styles.result, {
                [styles.ok]: result.success,
                [styles.fail]: !result.success,
              })}
            >
              <span className={styles.address}>{result.address}</span>
              {result.success
                ? ` — работает${result.name ? ` (${result.name})` : ''}`
                : ` — ${result.error || 'не отвечает'}`}
            </li>
          ))}

          {!test.results.length && (
            <li className={styles.hint}>Нет адресов для проверки</li>
          )}
        </ul>
      )}
    </form>
  );
};

export { BookFetcherCard };
