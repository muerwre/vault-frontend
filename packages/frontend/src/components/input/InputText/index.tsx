import {
  ChangeEvent,
  DetailedHTMLProps,
  FC,
  InputHTMLAttributes,
  ReactNode,
  useCallback,
  useState,
} from 'react';

import classNames from 'classnames';
import { EyeIcon, EyeOffIcon } from 'lucide-react';

import { InputWrapper } from '~/components/input/InputWrapper';
import { useTranslatedError } from '~/hooks/data/useTranslatedError';
import { useFocusEvent } from '~/hooks/dom/useFocusEvent';

import styles from './styles.module.scss';

export type InputTextProps = Omit<
  DetailedHTMLProps<InputHTMLAttributes<HTMLInputElement>, HTMLInputElement>,
  'prefix'
> & {
  handler?: (value: string) => void;
  title?: string;
  error?: string;
  suffix?: ReactNode;
  prefix?: ReactNode;
  /** `compact` is shorter and tighter, for inputs inside cards and rows. */
  variant?: 'default' | 'compact';
};

const InputText: FC<InputTextProps> = ({
  className = '',
  handler,
  required = false,
  title,
  error,
  value = '',
  suffix,
  prefix,
  variant = 'default',
  ...props
}) => {
  const { focused, onFocus, onBlur } = useFocusEvent();
  const [revealed, setRevealed] = useState(false);

  const onInput = useCallback(
    ({ target }: ChangeEvent<HTMLInputElement>) => {
      if (!handler) {
        return;
      }

      handler(target.value);
    },
    [handler],
  );

  const toggleRevealed = useCallback(
    () => setRevealed(!revealed),
    [setRevealed, revealed],
  );

  const translatedError = useTranslatedError(error);

  const type = props.type === 'password' && revealed ? 'text' : props.type;
  const RevealIcon = revealed ? EyeOffIcon : EyeIcon;

  return (
    <InputWrapper
      title={title}
      error={translatedError}
      focused={focused}
      notEmpty={!!value}
      compact={variant === 'compact'}
    >
      <div
        className={classNames(styles.input, {
          [styles.has_error]: !!error,
          [styles.has_prefix]: prefix,
          [styles.compact]: variant === 'compact',
        })}
      >
        {!!prefix && <div className={styles.prefix}>{prefix}</div>}

        <input
          {...props}
          onFocus={onFocus}
          onBlur={onBlur}
          type={type}
          onChange={onInput}
          className={classNames(styles.input_text, className)}
          value={value || ''}
        />

        {(!!suffix || props.type === 'password') && (
          <div className={styles.suffix}>
            {suffix}
            {props.type === 'password' && (
              <RevealIcon
                size={20}
                onClick={toggleRevealed}
                className={styles.reveal}
              />
            )}
          </div>
        )}
      </div>
    </InputWrapper>
  );
};

export { InputText };
