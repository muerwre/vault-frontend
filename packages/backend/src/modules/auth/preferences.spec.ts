import {
  parseUserPreferencesPatch,
  resolveUserPreferences,
} from '@vault/common/constants';

describe('user preferences', () => {
  it('fills in defaults and drops values gone stale', () => {
    expect(resolveUserPreferences(undefined)).toEqual({
      superpowers: false,
      shelf: false,
      theme: null,
    });
    expect(
      resolveUserPreferences({ shelf: true, theme: 'Gone', extra: 1 }),
    ).toEqual({ superpowers: false, shelf: true, theme: null });
    expect(resolveUserPreferences({ theme: 'Horizon' }).theme).toBe('Horizon');
  });

  it('takes known names with values of their kind', () => {
    expect(
      parseUserPreferencesPatch({ superpowers: true, theme: 'Sansevieria' }),
    ).toEqual({ value: { superpowers: true, theme: 'Sansevieria' } });
    expect(parseUserPreferencesPatch({ theme: null })).toEqual({
      value: { theme: null },
    });
  });

  it('refuses unknown names and wrong values, by name', () => {
    expect(
      parseUserPreferencesPatch({ shelf: 'yes', theme: 'Neon', nope: true }),
    ).toEqual({
      errors: {
        shelf: 'Неверное значение',
        theme: 'Неверное значение',
        nope: 'Нет такой настройки',
      },
    });
    expect(parseUserPreferencesPatch([])).toHaveProperty('errors');
    expect(parseUserPreferencesPatch('x')).toHaveProperty('errors');
  });
});
