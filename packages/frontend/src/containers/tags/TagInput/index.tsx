import {
  ChangeEvent,
  FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { TagAutocomplete } from '~/components/tags/TagAutocomplete';
import { TagWrapper } from '~/components/tags/TagWrapper';
import {
  SITE_TAG_SUGGESTIONS,
  TagSuggestions,
  useTagAutocomplete,
} from '~/hooks/tag/useTagAutocomplete';

import styles from './styles.module.scss';

const DEFAULT_PLACEHOLDER = 'Добавить тэги';

const prepareInput = (input: string, lowercase: boolean): string[] =>
  input
    .split(',')
    .map((title: string) => title.trim().substring(0, 64))
    .map((title) => (lowercase ? title.toLowerCase() : title))
    .filter((el) => el.length > 0);

interface Props {
  onAppend: (tags: string[]) => void;
  onClearTag: () => string | undefined;
  onSubmit: (last: string[]) => void;
  exclude: string[];
  /** What to suggest while typing; site tags by default, null for nothing. */
  suggestions?: TagSuggestions | null;
  /** Site tags are lower-case; other lists may keep what was typed. */
  lowercase?: boolean;
  maxLength?: number;
  placeholder?: string;
}

const TagInput: FC<Props> = ({
  exclude,
  onAppend,
  onClearTag,
  onSubmit,
  suggestions = SITE_TAG_SUGGESTIONS,
  lowercase = true,
  maxLength = 24,
  placeholder = DEFAULT_PLACEHOLDER,
}) => {
  const [focused, setFocused] = useState(false);
  const [input, setInput] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const options = useTagAutocomplete(input, exclude, suggestions);

  const onInput = useCallback(
    ({ target: { value } }: ChangeEvent<HTMLInputElement>) => {
      if (!value.trim()) {
        setInput(value || '');
        return;
      }

      const items = prepareInput(value, lowercase);

      if (items.length > 1) {
        onAppend(items.slice(0, items.length - 1));
      }

      setInput(items[items.length - 1] || '');
    },
    [onAppend, lowercase],
  );

  const onKeyDown = useCallback(
    ({ key }) => {
      if (key === 'Escape' && ref.current) {
        setInput('');
        ref.current.blur();
        return;
      }

      if (key === 'Backspace' && input === '') {
        setInput(onClearTag() || '');
        return;
      }

      if (key === ',' || key === 'Comma') {
        const created = prepareInput(input, lowercase);

        if (created.length) {
          onAppend(created);
        }

        setInput('');
      }
    },
    [input, setInput, onClearTag, onAppend, lowercase],
  );

  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(
    (event) => {
      if (!wrapper.current || !ref.current) {
        return;
      }

      if (wrapper.current.contains(event.target)) {
        ref.current.focus();
        return;
      }

      setFocused(false);

      if (input.trim()) {
        setInput('');
      }

      onSubmit([]);
    },
    [input, setInput, onSubmit],
  );

  const onAutocompleteSelect = useCallback(
    (val: string) => {
      setInput('');

      if (!val.trim()) {
        return;
      }

      onAppend([val]);
    },
    [onAppend, setInput],
  );

  const isAlbumTag = useMemo(() => input?.substr(0, 1) === '/', [input]);

  useEffect(() => {
    if (!focused) return;

    document.addEventListener('click', onBlur);
    return () => document.removeEventListener('click', onBlur);
  }, [onBlur, focused]);

  return (
    <div className={styles.wrap} ref={wrapper}>
      <TagWrapper
        title={input || placeholder}
        color={isAlbumTag ? 'primary' : undefined}
        deletable={false}
        className={styles.tag}
      >
        <input
          className={styles.input}
          type="text"
          value={input}
          size={1}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={onInput}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          ref={ref}
        />
      </TagWrapper>

      {!!suggestions && !!ref.current && (
        <TagAutocomplete
          visible={focused && input?.length > 0}
          exclude={exclude}
          input={ref.current}
          onSelect={onAutocompleteSelect}
          search={input}
          options={options}
        />
      )}
    </div>
  );
};

export { TagInput };
