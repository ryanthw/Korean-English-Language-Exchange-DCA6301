// Unit tests for the theme preference helpers (task 057, D6KELE-93).
import { describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY, isThemePreference, resolveTheme } from './theme';

describe('resolveTheme', () => {
  it('honours an explicit choice over the system setting', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('follows the system setting for "system", missing or invalid values', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme('purple', false)).toBe('light');
  });
});

describe('isThemePreference', () => {
  it('accepts only the three options', () => {
    expect(isThemePreference('light')).toBe(true);
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('system')).toBe(true);
    expect(isThemePreference('auto')).toBe(false);
    expect(isThemePreference(undefined)).toBe(false);
  });
});

describe('THEME_STORAGE_KEY', () => {
  it('matches the inline script in index.html', () => {
    expect(THEME_STORAGE_KEY).toBe('lm_theme');
  });
});
