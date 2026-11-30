// Theme preference helpers (task 057, D6KELE-93). The preference is per browser (localStorage).
// THEME_STORAGE_KEY and the `dark` class are duplicated in the inline pre-paint script in
// index.html: keep them in sync.
export const THEME_STORAGE_KEY = 'lm_theme';

export type ThemePreference = 'light' | 'dark' | 'system';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** Turn a stored preference (possibly missing or garbage) into the theme to paint. */
export function resolveTheme(stored: unknown, systemPrefersDark: boolean): 'light' | 'dark' {
  if (stored === 'light' || stored === 'dark') return stored;
  return systemPrefersDark ? 'dark' : 'light';
}
