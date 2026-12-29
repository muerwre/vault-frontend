import {
  ChangeEvent,
  KeyboardEvent,
  SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { MAX_IMAGE_DESCRIPTION_LENGTH } from '@vault/common/constants';
import autosize from 'autosize';
import classNames from 'classnames';
import { PencilIcon, PencilSparklesIcon } from 'lucide-react';

import styles from './styles.module.scss';

interface Props {
  value: string;
  onChange: (value: string) => void;
}

// inside a sortable grid a press starts a drag
const stopPropagation = (event: SyntheticEvent) => event.stopPropagation();

/** An icon in the photo's corner that turns into a field for its description. */
const ImageDescriptionInput = ({ value, onChange }: Props) => {
  const [isEditing, setIsEditing] = useState(false);

  const startEditing = useCallback(() => setIsEditing(true), []);
  const stopEditing = useCallback(() => setIsEditing(false), []);

  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = input.current;

    if (!isEditing || !element) {
      return;
    }

    autosize(element);
    element.focus();
    element.setSelectionRange(element.value.length, element.value.length);

    return () => {
      autosize.destroy(element);
    };
  }, [isEditing]);

  useEffect(() => {
    if (input.current) {
      autosize.update(input.current);
    }
  }, [value]);

  const onInput = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) =>
      // a description is one line, only wrapped; a pasted one may not be
      onChange(event.target.value.replace(/[\r\n]+/g, ' ')),
    [onChange],
  );

  // Enter and Escape close the field once released: dialogs listen for the
  // release of Escape, which has to land here to be kept from them.
  const isClosing = useRef(false);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();

    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      isClosing.current = !event.repeat;
    }
  }, []);

  const onKeyUp = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();

    if (isClosing.current) {
      setIsEditing(false);
    }
  }, []);

  // closed by a key, the field hands focus back to its button
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isEditing && isClosing.current) {
      isClosing.current = false;
      button.current?.focus();
    }
  }, [isEditing]);

  if (isEditing) {
    return (
      <textarea
        ref={input}
        rows={1}
        className={styles.input}
        value={value}
        onChange={onInput}
        onBlur={stopEditing}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onMouseDown={stopPropagation}
        onTouchStart={stopPropagation}
        maxLength={MAX_IMAGE_DESCRIPTION_LENGTH}
        placeholder="Описание"
        aria-label="Описание"
      />
    );
  }

  const Icon = value ? PencilSparklesIcon : PencilIcon;

  return (
    <button
      ref={button}
      type="button"
      className={classNames(styles.button, { [styles.filled]: !!value })}
      onClick={startEditing}
      onMouseDown={stopPropagation}
      onTouchStart={stopPropagation}
      title={value || 'Добавить описание'}
      aria-label="Описание"
    >
      <Icon size={14} aria-hidden />
    </button>
  );
};

export { ImageDescriptionInput };
