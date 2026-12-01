import type { JournalEntrySummary } from '../../../api/journalApi';

// entryDate is the user's local date as YYYY-MM-DD. Build the Date from its parts: new Date('2026-11-24')
// would read it as UTC midnight, which shows the day before in time zones west of UTC.

function parseYmd(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

const locale = (language: 'en' | 'ko') => (language === 'ko' ? 'ko-KR' : 'en-US');

/** "Tuesday, November 24, 2026" / "2026년 11월 24일 화요일". */
export function formatEntryDate(ymd: string, language: 'en' | 'ko'): string {
  const d = parseYmd(ymd);
  if (!d) return ymd;
  return d.toLocaleDateString(locale(language), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

/** "Tue, Nov 24, 2026" / "2026년 11월 24일 (화)": for history rows. */
export function formatEntryDateShort(ymd: string, language: 'en' | 'ko'): string {
  const d = parseYmd(ymd);
  if (!d) return ymd;
  return d.toLocaleDateString(locale(language), { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

/** Appends a page, skipping ids already shown (a repeated "Load more" can't add duplicates). */
export function appendEntries(current: JournalEntrySummary[], page: JournalEntrySummary[]): JournalEntrySummary[] {
  const seen = new Set(current.map((e) => e.id));
  return [...current, ...page.filter((e) => !seen.has(e.id))];
}

/** "/journal/12" → 12; anything that isn't a positive whole number → null (shown as "Entry not found"). */
export function parseEntryId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
