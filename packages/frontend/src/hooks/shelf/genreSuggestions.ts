import { apiGetShelfGenres } from '~/api/shelf';
import { API } from '~/constants/api';
import type { TagSuggestions } from '~/hooks/tag/useTagAutocomplete';

/** Genres on shelf books and the standard FictionBook ones. */
export const GENRE_SUGGESTIONS: TagSuggestions = {
  key: API.SHELF.GENRES,
  fetch: async (search, exclude) =>
    (await apiGetShelfGenres(search, exclude)).genres,
};
