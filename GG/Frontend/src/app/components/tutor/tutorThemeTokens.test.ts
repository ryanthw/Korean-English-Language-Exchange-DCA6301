// Tutor screens must follow the theme (task 057, D6KELE-93): theme tokens only, no fixed palette
// colors, which don't change in dark mode. Rules: docs/design/ui-spec.md → Color tokens.
import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>('./**/*.tsx', { query: '?raw', import: 'default', eager: true });

const FIXED_COLOR =
  /\b(?:bg|text|border|ring|from|via|to|fill|stroke|outline|divide|placeholder)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g;

describe('tutor components use theme tokens only', () => {
  it('finds the component sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(5);
  });

  it.each(Object.entries(sources))('%s', (_path, source) => {
    expect(source.match(FIXED_COLOR) ?? []).toEqual([]);
  });
});
