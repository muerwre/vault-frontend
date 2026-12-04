import { ChangeEvent, FC, useCallback } from 'react';

import { BookIcon, EighthNotesIcon, ImagePlusIcon } from 'lucide-react';

import { Button } from '~/components/input/Button';
import { ButtonGroup } from '~/components/input/ButtonGroup';
import { DOCUMENT_ACCEPT, COMMENT_UPLOAD_TYPES } from '~/constants/uploads';
import { getFileType } from '~/utils/uploader';

interface Props {
  onUpload: (files: File[]) => void;
}

const CommentFormAttachButtons: FC<Props> = ({ onUpload }) => {
  const onInputChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      event.preventDefault();

      const files = Array.from(event.target?.files ?? []).filter((file) => {
        const type = getFileType(file);
        return !!type && COMMENT_UPLOAD_TYPES.includes(type);
      });

      // lets the same file be picked again after it was removed
      event.target.value = '';

      if (!files.length) return;

      onUpload(files);
    },
    [onUpload],
  );

  return (
    <ButtonGroup>
      <Button
        iconLeft={<ImagePlusIcon size={16} />}
        size="small"
        color="gray"
        iconOnly
        type="button"
      >
        <input type="file" onInput={onInputChange} multiple accept="image/*" />
      </Button>

      <Button
        iconRight={<EighthNotesIcon size={16} />}
        size="small"
        color="gray"
        iconOnly
        type="button"
      >
        <input type="file" onInput={onInputChange} multiple accept="audio/*" />
      </Button>

      <Button
        iconRight={<BookIcon size={16} />}
        size="small"
        color="gray"
        iconOnly
        type="button"
      >
        <input
          type="file"
          onInput={onInputChange}
          multiple
          accept={DOCUMENT_ACCEPT}
        />
      </Button>
    </ButtonGroup>
  );
};

export { CommentFormAttachButtons };
