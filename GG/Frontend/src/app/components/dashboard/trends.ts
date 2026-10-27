import type { Trends } from './types';

// Display logic for the Trends chart, kept out of the component so it can be
// unit-tested once the frontend has a test runner (docs/development.md → "Writing tests").

type Language = 'en' | 'ko';
type TrendPoint = Trends['points'][number];

/**
 * A `YYYY-MM-DD` local date as a Date at local midnight. `new Date('2026-10-27')` would be
 * UTC midnight, which is the previous day in negative-offset time zones (task 011, finding 4).
 */
export function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Empty when every point is zero, or there are no points (features/home-dashboard.md → Empty states). */
export function isTrendsEmpty(trends: Trends): boolean {
  return trends.points.every((p) => p.activities === 0 && p.xpEarned === 0);
}

export function trendTotals(points: TrendPoint[]): { activities: number; xpEarned: number } {
  return points.reduce(
    (sum, p) => ({ activities: sum.activities + p.activities, xpEarned: sum.xpEarned + p.xpEarned }),
    { activities: 0, xpEarned: 0 },
  );
}

function locale(language: Language): string {
  return language === 'ko' ? 'ko-KR' : 'en-US';
}

/** Y-axis label, compact so the axes stay narrow at 360 px: "1.2K" / "1.2천". */
export function formatAxisNumber(n: number, language: Language): string {
  return new Intl.NumberFormat(locale(language), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** X-axis label: "10/27" / "10. 27." for days, "Oct 20" / "10월 20일" for weeks (Monday of the week). */
export function formatTick(date: string, bucket: Trends['bucket'], language: Language): string {
  const options: Intl.DateTimeFormatOptions =
    bucket === 'week' ? { month: 'short', day: 'numeric' } : { month: 'numeric', day: 'numeric' };
  return new Intl.DateTimeFormat(locale(language), options).format(parseLocalDate(date));
}

/** Tooltip heading: the full date for days, "Week of Oct 20" / "10월 20일 주" for weeks. */
export function formatTooltipLabel(
  date: string,
  bucket: Trends['bucket'],
  t: (en: string, ko: string) => string,
  language: Language,
): string {
  const d = parseLocalDate(date);
  if (bucket === 'week') {
    const day = new Intl.DateTimeFormat(locale(language), { month: 'short', day: 'numeric' }).format(d);
    return t(`Week of ${day}`, `${day} 주`);
  }
  return new Intl.DateTimeFormat(locale(language), { month: 'short', day: 'numeric', weekday: 'short' }).format(d);
}
