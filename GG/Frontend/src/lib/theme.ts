// Theme preference helpers (task 057, D6KELE-93). The preference is per browser (localStorage).
// THEME_STORAGE_KEY, the three values and the `dark` class are duplicated in the inline
// pre-paint script in index.html: keep them in sync (theme.test.ts runs that script).
export const THEME_STORAGE_KEY = 'lm_theme';

export type ThemePreference = 'light' | 'dark' | 'system';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}
