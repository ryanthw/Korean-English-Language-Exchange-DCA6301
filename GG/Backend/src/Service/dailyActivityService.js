// The one writer for UserDailyActivity (task 003; data-model.md, home-dashboard.md → Rules).
// Each call adds to the counters of the user's row for their local day, creating it if needed.
import db from '../models/index.js';
import { localDateFor } from './localDate.js';

export const DAILY_ACTIVITY_COUNTERS = [
  'xpEarned',
  'gamesCompleted',
  'tutorMessages',
  'tutorSessions',
  'chatMessages',
  'speakingSeconds',
  'callMinutes',
  'callsCompleted',
  'aiOtherCalls',
  'tutorXpEarned',
  'journalChecks',
  'journalEntries',
];

/** Keeps known counters with positive amounts (rounded). Everything else is dropped. */
export function cleanDeltas(deltas) {
  const clean = {};
  if (!deltas || typeof deltas !== 'object') return clean;
  for (const name of DAILY_ACTIVITY_COUNTERS) {
    const amount = Math.round(Number(deltas[name]));
    if (Number.isFinite(amount) && amount > 0) clean[name] = amount;
  }
  return clean;
}

/**
 * The single atomic upsert-and-increment, safe across Passenger processes.
 * Increments use placeholders, not VALUES(col) (deprecated since MySQL 8.0.20).
 * Bind parameters, not replacements: Sequelize formats Date replacements in the server's local
 * time zone but bind values in UTC (D6KELE-78). Column names come from DAILY_ACTIVITY_COUNTERS only.
 */
export function buildUpsert(userId, activityDate, clean, now) {
  const columns = Object.keys(clean);
  const bind = { userId, activityDate, now };
  columns.forEach((c) => { bind[c] = clean[c]; });
  const sql =
    `INSERT INTO UserDailyActivity (userId, activityDate, ${columns.join(', ')}, createdAt, updatedAt) ` +
    `VALUES ($userId, $activityDate, ${columns.map((c) => `$${c}`).join(', ')}, $now, $now) ` +
    `ON DUPLICATE KEY UPDATE ${columns.map((c) => `${c} = ${c} + $${c}`).join(', ')}, updatedAt = $now`;
  return { sql, bind };
}

/**
 * Adds `deltas` (e.g. { xpEarned: 40, gamesCompleted: 1 }) to the user's row for the
 * local date of `at` in their UserProfile.default_time_zone (UTC if none).
 * Non-fatal: returns false instead of throwing, so it never breaks the action being recorded.
 * With a `transaction`, errors are rethrown: a failed statement can leave the caller's
 * transaction unusable, so the caller has to roll back rather than commit without the row.
 */
export async function recordActivity(userId, deltas, { transaction, at = new Date() } = {}) {
  const clean = cleanDeltas(deltas);
  if (!userId || Object.keys(clean).length === 0) return false;
  try {
    const profile = await db.UserProfile.findByPk(userId, {
      attributes: ['default_time_zone'],
      transaction,
    });
    const activityDate = localDateFor(at, profile?.default_time_zone);
    const { sql, bind } = buildUpsert(userId, activityDate, clean, new Date());
    await db.sequelize.query(sql, { bind, transaction });
    return true;
  } catch (err) {
    if (transaction) throw err;
    console.error('Failed to record daily activity (non-fatal):', err.message);
    return false;
  }
}
