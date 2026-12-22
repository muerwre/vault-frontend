import { PreferenceToggle } from '~/containers/auth/PreferenceToggle';

/** Superpowers: unfinished features shown early. */
const SuperPowersToggle = () => (
  <PreferenceToggle
    preference="superpowers"
    title="Прорицатель"
    subtitleOn="Видишь фичи раньше других"
  />
);

export { SuperPowersToggle };
