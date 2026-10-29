import type { Milestones } from './types';

// Display logic for the Milestones card, kept out of the component so it can be
// unit-tested once the frontend has a test runner (docs/development.md → "Writing tests").

type Language = 'en' | 'ko';
type Translate = (en: string, ko: string) => string;

/** Empty only when there are no earned and no upcoming badges (features/home-dashboard.md → Empty states). */
export function isMilestonesEmpty(data: Milestones): boolean {
  return data.recent.length === 0 && data.next.length === 0;
}

/** Badge progress in percent, clamped to 0–100. 0 when goal isn't a positive number. */
export function badgeProgressPercent(progress: number, goal: number): number {
  if (!Number.isFinite(progress) || !Number.isFinite(goal) || goal <= 0) return 0;
  return Math.min(100, Math.max(0, (progress / goal) * 100));
}

const TIERS: Record<string, { en: string; ko: string }> = {
  bronze: { en: 'Bronze', ko: '브론즈' },
  silver: { en: 'Silver', ko: '실버' },
  gold: { en: 'Gold', ko: '골드' },
  platinum: { en: 'Platinum', ko: '플래티넘' },
};

/** The badge tier in the UI language (task 017, D3). A tier we don't know is shown as sent. */
export function tierLabel(tier: string, t: Translate): string {
  const label = TIERS[tier.toLowerCase()];
  return label ? t(label.en, label.ko) : tier;
}

/**
 * When a badge was earned, as a short local date: "Oct 27" / "10월 27일", with the year when it
 * isn't the current year (task 017, D4). '' for a date that doesn't parse.
 */
export function formatEarnedDate(iso: string, language: Language, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (date.getFullYear() !== now.getFullYear()) options.year = 'numeric';
  return new Intl.DateTimeFormat(language === 'ko' ? 'ko-KR' : 'en-US', options).format(date);
}
