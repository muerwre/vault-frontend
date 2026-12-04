import { useEffect, useMemo, useState } from 'react';

import useSWR from 'swr';

import { apiGetTagSuggestions } from '~/api/tags';
import { API } from '~/constants/api';

/** Where a tag input's suggestions come from. */
export interface TagSuggestions {
  /** Cache namespace; two sources must not share one. */
  key: string;
  fetch: (search: string, exclude: string[]) => Promise<string[]>;
}

/** The site's own tags. */
export const SITE_TAG_SUGGESTIONS: TagSuggestions = {
  key: API.TAG.AUTOCOMPLETE,
  fetch: async (search, exclude) =>
    (await apiGetTagSuggestions({ search, exclude })).tags || [],
};

/** Suggestions for what is typed, debounced; none without a source. */
export const useTagAutocomplete = (
  input: string,
  exclude: string[],
  source: TagSuggestions | null = SITE_TAG_SUGGESTIONS,
): string[] => {
  const [search, setSearch] = useState('');

  useEffect(() => {
    const timeout = setTimeout(() => setSearch(input), 200);
    return () => clearTimeout(timeout);
  }, [input]);

  const { data } = useSWR(
    source && search
      ? `${source.key}?tag=${search}&exclude=${exclude.join(',')}`
      : null,
    () => source!.fetch(search, exclude),
  );

  return useMemo(() => (search ? (data ?? []) : []), [data, search]);
};
