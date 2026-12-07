/** Colour themes, by the names the frontend keys them with. */
export const USER_THEMES = ['Default', 'Horizon', 'Sansevieria'] as const;

export type UserTheme = (typeof USER_THEMES)[number];

/** A user's own settings for how the site behaves for them; never public. */
export interface UserPreferences {
  /** Unfinished features shown early. */
  superpowers: boolean;
  /** The shelf tab: book search and downloads. */
  shelf: boolean;
  /** Null until the user picks one, so a device keeps its own until then. */
  theme: UserTheme | null;
}

export type UserPreferenceKey = keyof UserPreferences;

type Descriptor =
  | { type: 'boolean'; default: boolean }
  | { type: 'enum'; values: readonly string[]; default: string | null };

/**
 * Every preference, its type and default. A new one is added here and to
 * {@link UserPreferences}; storage and the endpoint need nothing else.
 */
export const USER_PREFERENCES: Record<UserPreferenceKey, Descriptor> = {
  superpowers: { type: 'boolean', default: false },
  shelf: { type: 'boolean', default: false },
  theme: { type: 'enum', values: USER_THEMES, default: null },
};

const isValid = (key: UserPreferenceKey, value: unknown): boolean => {
  const descriptor = USER_PREFERENCES[key];

  return descriptor.type === 'boolean'
    ? typeof value === 'boolean'
    : value === null ||
        (typeof value === 'string' && descriptor.values.includes(value));
};

const isKey = (key: string): key is UserPreferenceKey =>
  Object.prototype.hasOwnProperty.call(USER_PREFERENCES, key);

/** Stored preferences with defaults filled in; values gone stale fall back too. */
export const resolveUserPreferences = (stored: unknown): UserPreferences => {
  const source =
    stored && typeof stored === 'object'
      ? (stored as Record<string, unknown>)
      : {};

  return Object.fromEntries(
    (Object.keys(USER_PREFERENCES) as UserPreferenceKey[]).map((key) => [
      key,
      isValid(key, source[key]) ? source[key] : USER_PREFERENCES[key].default,
    ]),
  ) as unknown as UserPreferences;
};

/**
 * A change to some preferences, checked: unknown names and values of the
 * wrong kind are errors, keyed by name.
 */
export const parseUserPreferencesPatch = (
  raw: unknown,
):
  | { value: Partial<UserPreferences> }
  | { errors: Record<string, string> } => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { errors: { preferences: 'Ожидался объект' } };
  }

  const value: Record<string, unknown> = {};
  const errors: Record<string, string> = {};

  for (const [key, item] of Object.entries(raw)) {
    if (!isKey(key)) {
      errors[key] = 'Нет такой настройки';
    } else if (!isValid(key, item)) {
      errors[key] = 'Неверное значение';
    } else {
      value[key] = item;
    }
  }

  return Object.keys(errors).length > 0
    ? { errors }
    : { value: value as Partial<UserPreferences> };
};
