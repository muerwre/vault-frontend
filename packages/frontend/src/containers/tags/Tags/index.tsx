import { FC, HTMLAttributes, useCallback, useMemo, useState } from 'react';

import { TagField } from '~/components/common/TagField';
import { Tag } from '~/components/tags/Tag';
import { TagInput } from '~/containers/tags/TagInput';
import type { TagSuggestions } from '~/hooks/tag/useTagAutocomplete';
import { ITag } from '~/types';
import { uniq } from '~/utils/ramda';
import { separateTags } from '~/utils/tag';

type Props = HTMLAttributes<HTMLDivElement> & {
  tags: Partial<ITag>[];
  deletable?: boolean;
  editable?: boolean;
  onTagsChange?: (tags: string[]) => void;
  onTagClick?: (tag: Partial<ITag>) => void;
  onTagDelete?: (id: ITag['ID']) => void;
  /** Passed to the input; see {@link TagInput}. */
  suggestions?: TagSuggestions | null;
  lowercase?: boolean;
  maxLength?: number;
  placeholder?: string;
};

export const Tags: FC<Props> = ({
  tags,
  deletable,
  editable,
  onTagsChange,
  onTagClick,
  onTagDelete,
  suggestions,
  lowercase,
  maxLength,
  placeholder,
  ...props
}) => {
  const [data, setData] = useState<string[]>([]);

  const [catTags, ordinaryTags] = useMemo(() => separateTags(tags), [tags]);

  const onSubmit = useCallback(
    (last: string[]) => {
      if (!onTagsChange) {
        return;
      }

      const exist = tags.map((tag) => tag.title);
      const uniqueTags = uniq([...exist, ...data, ...last]).filter(
        (el) => el,
      ) as string[];

      if (uniqueTags.length === exist.length) {
        return;
      }

      onTagsChange(uniqueTags);
      setData([]);
    },
    [data, onTagsChange, tags],
  );

  const onAppendTag = useCallback(
    (created: string[]) => {
      setData(
        uniq([...data, ...created]).filter(
          (title) => !tags.some((it) => it.title?.trim() === title?.trim()),
        ),
      );
    },
    [data, setData, tags],
  );

  const onClearTag = useCallback((): string | undefined => {
    if (!data.length) return;
    const last = data[data.length - 1];
    setData(data.slice(0, data.length - 1));
    return last;
  }, [data, setData]);

  const exclude = useMemo(
    () => [
      ...(data || []),
      ...(tags || []).filter((el) => el.title).map(({ title }) => title!),
    ],
    [data, tags],
  );

  return (
    <TagField {...props}>
      {catTags.map((tag) => (
        <Tag
          key={tag.title}
          tag={tag}
          onClick={onTagClick}
          deletable={deletable}
          onDelete={onTagDelete}
        />
      ))}

      {ordinaryTags.map((tag) => (
        <Tag
          key={tag.title}
          tag={tag}
          onClick={onTagClick}
          deletable={deletable}
          onDelete={onTagDelete}
        />
      ))}

      {data.map((title) => (
        <Tag key={title} tag={{ title }} editing />
      ))}

      {editable && (
        <TagInput
          onAppend={onAppendTag}
          onClearTag={onClearTag}
          onSubmit={onSubmit}
          exclude={exclude}
          suggestions={suggestions}
          lowercase={lowercase}
          maxLength={maxLength}
          placeholder={placeholder}
        />
      )}
    </TagField>
  );
};
