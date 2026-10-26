// Display logic for the Learning stats card, kept out of the components so it can be
// unit-tested once the frontend has a test runner (docs/development.md → "Writing tests").

/** Level progress in percent, clamped to 0–100. 0 when xpPerLevel isn't a positive number. */
export function levelProgressPercent(xpIntoLevel: number, xpPerLevel: number): number {
  if (!Number.isFinite(xpIntoLevel) || !Number.isFinite(xpPerLevel) || xpPerLevel <= 0) return 0;
  return Math.min(100, Math.max(0, (xpIntoLevel / xpPerLevel) * 100));
}

/** Empty when the user has no games, words or XP yet (features/home-dashboard.md → Empty states). */
export function isLearningStatsEmpty(data: {
  gamesPlayed: number;
  wordsLearned: number;
  xp: number;
}): boolean {
  return data.gamesPlayed === 0 && data.wordsLearned === 0 && data.xp === 0;
}

export function formatNumber(n: number, language: 'en' | 'ko'): string {
  return new Intl.NumberFormat(language === 'ko' ? 'ko-KR' : 'en-US').format(n);
}
