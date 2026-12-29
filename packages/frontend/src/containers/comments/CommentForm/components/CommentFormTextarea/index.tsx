import { useCallback } from 'react';

import { observer } from 'mobx-react-lite';

import {
  MarkdownEditor,
  MarkdownFormatter,
} from '~/components/input/MarkdownEditor';
import { useRandomPhrase } from '~/constants/phrases';
import { useAuth } from '~/hooks/auth/useAuth';
import { useCommentFormContext } from '~/hooks/comments/useCommentFormFormik';

interface Props {
  onPaste?: (event: ClipboardEvent) => void;
  onFormatter?: (formatter: MarkdownFormatter | null) => void;
}

const CommentFormTextarea = observer(({ onPaste, onFormatter }: Props) => {
  const { values, handleChange, handleSubmit, isSubmitting } =
    useCommentFormContext();

  const { isUser } = useAuth();

  const onSubmit = useCallback(() => handleSubmit(undefined), [handleSubmit]);
  const placeholder = useRandomPhrase('SIMPLE');

  return (
    <MarkdownEditor
      value={values.text}
      onChange={handleChange('text')}
      onSubmit={onSubmit}
      onPaste={onPaste}
      onFormatter={onFormatter}
      disabled={isSubmitting}
      placeholder={placeholder}
      loadOn={isUser ? 'focus' : 'never'}
    />
  );
});

export { CommentFormTextarea };
