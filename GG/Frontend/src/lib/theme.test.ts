// Tests for the theme preference helpers and the pre-paint script (task 057, D6KELE-93).
import { describe, expect, it } from 'vitest';
import indexHtml from '../../index.html?raw';
import { THEME_STORAGE_KEY, isThemePreference } from './theme';

describe('isThemePreference', () => {
  it('accepts only the three options', () => {
    expect(isThemePreference('light')).toBe(true);
    expect(isThemePreference('dark')).toBe(true);
    expect(isThemePreference('system')).toBe(true);
    expect(isThemePreference('auto')).toBe(false);
    expect(isThemePreference(undefined)).toBe(false);
  });
});

// The inline <head> script paints the first frame, so these tests run the real one from index.html.
const prePaint = [...indexHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((match) => match[1])
  .find((code) => code.includes('prefers-color-scheme'));

interface Load {
  stored?: string;
  systemDark: boolean;
  blocked?: boolean;
}

function runPrePaint({ stored, systemDark, blocked = false }: Load) {
  if (!prePaint) throw new Error('pre-paint theme script not found in index.html');
  const items = new Map<string, string>();
  if (stored !== undefined) items.set(THEME_STORAGE_KEY, stored);
  const refuseIfBlocked = () => {
    if (blocked) throw new Error('SecurityError');
  };
  const localStorage = {
    getItem: (key: string) => {
      refuseIfBlocked();
      return items.get(key) ?? null;
    },
    removeItem: (key: string) => {
      refuseIfBlocked();
      items.delete(key);
    },
  };
  const classes = new Set<string>();
  const style: { colorScheme?: string } = {};
  const document = { documentElement: { classList: { add: (name: string) => classes.add(name) }, style } };
  const window = { matchMedia: () => ({ matches: systemDark }) };
  new Function('localStorage', 'window', 'document', prePaint)(localStorage, window, document);
  return { dark: classes.has('dark'), colorScheme: style.colorScheme, saved: items.get(THEME_STORAGE_KEY) };
}

describe('pre-paint script in index.html', () => {
  it('honours a saved choice over the system setting', () => {
    expect(runPrePaint({ stored: 'dark', systemDark: false })).toMatchObject({ dark: true, colorScheme: 'dark' });
    expect(runPrePaint({ stored: 'light', systemDark: true }).dark).toBe(false);
  });

  it('follows the system setting for "system" or nothing saved', () => {
    expect(runPrePaint({ stored: 'system', systemDark: true }).dark).toBe(true);
    expect(runPrePaint({ systemDark: true }).dark).toBe(true);
    expect(runPrePaint({ systemDark: false }).dark).toBe(false);
  });

  it('still follows the system setting when storage is blocked', () => {
    expect(runPrePaint({ systemDark: true, blocked: true }).dark).toBe(true);
    expect(runPrePaint({ systemDark: false, blocked: true }).dark).toBe(false);
  });

  // next-themes would otherwise apply the unknown value as a class and repaint the page light.
  it('drops an invalid saved value so next-themes falls back to "system" too', () => {
    expect(runPrePaint({ stored: 'purple', systemDark: true })).toMatchObject({ dark: true, saved: undefined });
  });

  it('keeps a valid saved value', () => {
    expect(runPrePaint({ stored: 'system', systemDark: false }).saved).toBe('system');
  });
});
