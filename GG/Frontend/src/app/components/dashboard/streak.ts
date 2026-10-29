// Pure helpers for StreakCard, kept out of the component so they can be tested once the frontend has a runner.

/** A whole, non-negative day count. Anything else (missing field, NaN, negative) is 0. */
export function normalizeStreakDays(days: number | null | undefined): number {
  return typeof days === 'number' && Number.isFinite(days) && days > 0 ? Math.floor(days) : 0;
}

/** "1 day" / "5 days" in English, "5일" in Korean (no plural). */
export function streakDaysLabel(days: number, language: string): string {
  if (language === 'ko') return `${days}일`;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
