// Practice streak for the Home Dashboard (task 021, D6KELE-21; home-dashboard.md → Rules → Streak).
// Called by dashboardService.getSummary with the session user's id. The date logic is pure and
// exported for tests.
import db from '../models/index.js';
import { addDays, localDateFor } from './localDate.js';

/**
 * How far back getStreak reads (one bounded query per request), so a streak shows at most this
 * many days. UserDailyActivity only has data since the task 003 backfill (plan D2).
 */
export const STREAK_WINDOW_DAYS = 366;

// The counters that make a day a practice day (plan D4). XP alone doesn't: the game that earned it counts.
// journalEntries: the day's first successful journal check (task 063).
const PRACTICE_COUNTERS = ['gamesCompleted', 'tutorSessions', 'callsCompleted', 'chatMessages', 'tutorMessages', 'journalEntries'];
const PRACTICE_SQL = `(${PRACTICE_COUNTERS.join(' + ')}) > 0`;

/** True if a UserDailyActivity row counts as practice. */
export function isPracticeDay(row) {
  return PRACTICE_COUNTERS.reduce((sum, name) => sum + (Number(row?.[name]) || 0), 0) > 0;
}

const dateOf = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/**
 * `{ days, practicedToday }` from the practice dates ('YYYY-MM-DD', any order, duplicates ok)
 * and the user's local `today`. The streak ends today, or yesterday if the user hasn't
 * practiced yet today, so it isn't shown as broken before they do. A date after `today`
 * (written before the user moved to a zone that is behind) counts as today, as in the trend chart.
 */
export function computeStreak(dates, today) {
  const practiced = new Set((dates ?? []).map((d) => {
    const date = dateOf(d);
    return date > today ? today : date;
  }));
  const practicedToday = practiced.has(today);
  let day = practicedToday ? today : addDays(today, -1);
  let days = 0;
  while (practiced.has(day)) {
    days += 1;
    day = addDays(day, -1);
  }
  return { days, practicedToday };
}

/** `streak` block of the dashboard summary. 2 queries: the user's time zone, then their practice dates. */
export async function getStreak(userId, { at = new Date() } = {}) {
  const profile = await db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true });
  const today = localDateFor(at, profile?.default_time_zone);
  const { Op } = db.Sequelize;
  const rows = await db.UserDailyActivity.findAll({
    where: {
      userId,
      // No upper bound: rows dated after today count as today (computeStreak).
      activityDate: { [Op.gte]: addDays(today, -(STREAK_WINDOW_DAYS - 1)) },
      [Op.and]: db.sequelize.literal(PRACTICE_SQL),
    },
    attributes: ['activityDate'],
    raw: true,
  });
  return computeStreak(rows.map((row) => row.activityDate), today);
}
