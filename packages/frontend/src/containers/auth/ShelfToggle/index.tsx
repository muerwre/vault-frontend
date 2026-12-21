import { PreferenceToggle } from '~/containers/auth/PreferenceToggle';

/** The shelf tab: book search and downloads. */
const ShelfToggle = () => (
  <PreferenceToggle
    preference="shelf"
    title="Книжный червь"
    subtitleOn="Поиск книг в разделе ШЕЛФ"
  />
);

export { ShelfToggle };
