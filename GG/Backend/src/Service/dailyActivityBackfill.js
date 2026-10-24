// Pure helpers for filling UserDailyActivity from existing GameSession rows
// (migration 25create-UserDailyActivity, task 003). No DB access here.
import { localDateFor } from './localDate.js';

/**
 * DATETIME values come back from raw queries as Date objects, or as
 * 'YYYY-MM-DD HH:MM:SS' strings with no zone. Sequelize stores them in UTC
 * (no `timezone` option is configured), so a zoneless string is read as UTC.
 */
export function toInstant(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' && value.trim() !== '') {
    const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.trim().replace(' ', 'T')}Z`;
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

/**
 * Groups completed game sessions into one row per user per local day.
 * @param {Array<{ userId: number, completedAt: Date|string|null, xpEarned: number|null, timeZone?: string|null }>} sessions
 * @returns {Array<{ userId: number, activityDate: string, xpEarned: number, gamesCompleted: number }>}
 *   sorted by userId, then activityDate. Sessions without a usable completedAt are skipped.
 */
export function groupSessionsByLocalDay(sessions) {
  const byKey = new Map();
  for (const session of sessions) {
    const at = toInstant(session.completedAt);
    if (!at || session.userId == null) continue;
    const activityDate = localDateFor(at, session.timeZone);
    const key = `${session.userId}|${activityDate}`;
    let row = byKey.get(key);
    if (!row) {
      row = { userId: Number(session.userId), activityDate, xpEarned: 0, gamesCompleted: 0 };
      byKey.set(key, row);
    }
    row.xpEarned += Math.max(0, Number(session.xpEarned) || 0);
    row.gamesCompleted += 1;
  }
  return [...byKey.values()].sort(
    (a, b) => a.userId - b.userId || a.activityDate.localeCompare(b.activityDate)
  );
}
