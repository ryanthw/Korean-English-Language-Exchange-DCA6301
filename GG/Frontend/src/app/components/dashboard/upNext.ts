import type { Upcoming } from './types';

// Pure helpers for UpNextCard (task 013). No React, and "now" is always passed in, so they can be
// tested once the frontend has a test runner.

/** The Join button shows from this long before a meeting starts until it ends. */
export const JOIN_LEAD_MS = 10 * 60 * 1000;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/**
 * Offset in minutes from an ISO-8601 string ("…+09:00", "…-0500", "…Z"). NaN if there is
 * none: without an offset the display (this offset) and `Date.parse` (browser-local) would
 * disagree, so the string fails like any other unparsable one.
 */
export function parseOffsetMinutes(iso: string): number {
  if (/Z$/i.test(iso)) return 0;
  const m = /([+-])(\d{2}):?(\d{2})$/.exec(iso);
  if (!m) return NaN;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === '-' ? -minutes : minutes;
}

/**
 * The instant shifted so its UTC fields read as wall-clock time in the string's own offset.
 * Format it with `timeZone: 'UTC'`. NaN for an unparsable string.
 */
function shiftedToOffset(iso: string, at: number = Date.parse(iso)): Date {
  return new Date(at + parseOffsetMinutes(iso) * MINUTE_MS);
}

function localDayNumber(shifted: Date): number {
  return Math.floor(shifted.getTime() / DAY_MS);
}

export type DayKind = 'today' | 'tomorrow' | 'other';

/** Whether `startsAt` falls today or tomorrow, judged in the offset `startsAt` carries. */
export function dayKind(startsAt: string, now: number): DayKind {
  const start = shiftedToOffset(startsAt);
  if (Number.isNaN(start.getTime())) return 'other';
  const diff = localDayNumber(start) - localDayNumber(shiftedToOffset(startsAt, now));
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return 'other';
}

function locale(language: string): string {
  return language === 'ko' ? 'ko-KR' : 'en-US';
}

/** "3:00 PM" / "오후 3:00", in the offset of `startsAt`. '' for an unparsable string. */
export function formatMeetingTime(startsAt: string, language: string): string {
  const start = shiftedToOffset(startsAt);
  if (Number.isNaN(start.getTime())) return '';
  return new Intl.DateTimeFormat(locale(language), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(start);
}

/** "Mon, Oct 26" / "10월 26일 (월)", in the offset of `startsAt`. '' for an unparsable string. */
export function formatMeetingDate(startsAt: string, language: string): string {
  const start = shiftedToOffset(startsAt);
  if (Number.isNaN(start.getTime())) return '';
  return new Intl.DateTimeFormat(locale(language), { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(start);
}

/** Join shows from 10 minutes before `startsAt` until `endsAt`. */
export function isJoinable(startsAt: string, endsAt: string, now: number): boolean {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return now >= start - JOIN_LEAD_MS && now < end;
}

export type PendingCountKey = 'friendRequests' | 'challenges' | 'teamInvites' | 'callInvites';

export interface PendingRow {
  key: PendingCountKey;
  count: number;
  /** Where the row links. Call invites ring live (IncomingCallNotifier), so they're a count only. */
  to: string | null;
}

const PENDING_ROUTES: [PendingCountKey, string | null][] = [
  ['friendRequests', '/partners'],
  ['challenges', '/games'],
  ['teamInvites', '/games'],
  ['callInvites', null],
];

/** One row per non-zero count, in display order. */
export function pendingRows(pending: Upcoming['pending']): PendingRow[] {
  return PENDING_ROUTES.map(([key, to]) => ({ key, count: pending[key], to })).filter((r) => r.count > 0);
}

/** Item rows link to the same route as their count row. */
export function pendingItemRoute(type: Upcoming['pending']['items'][number]['type']): string {
  return type === 'friendRequest' ? '/partners' : '/games';
}

/** Nothing to show: no meetings and every pending count is 0 (contract → Empty states). */
export function isUpNextEmpty(data: Upcoming): boolean {
  return data.meetings.length === 0 && pendingRows(data.pending).length === 0;
}

/** Stable per-row key (also the in-flight guard key and toast id for Accept/Decline, task 019). */
export function pendingItemKey(item: Pick<Upcoming['pending']['items'][number], 'type' | 'id'>): string {
  return `${item.type}-${item.id}`;
}
