import { FC } from 'react';

import { PreferenceToggle } from '~/containers/auth/PreferenceToggle';

/** The shelf tab: book search and downloads. */
const ShelfToggle: FC = () => (
  <PreferenceToggle
    preference="shelf"
    title="Книжный червь"
    subtitleOn="Поиск книг в разделе ШЕЛФ"
  />
);

export { ShelfToggle };
