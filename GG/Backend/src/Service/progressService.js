// Learning stats and trends for the Home Dashboard (task 003; api.md → `learning`, `trends`).
// The dashboard summary endpoint (D6KELE-19) calls getLearningProgress and getTrends.
// The shaping helpers are pure and exported for tests.
import db from '../models/index.js';
import { xpForLevel } from './gameConfig.js';
import { localDateFor, addDays, weekStart, dateRange } from './localDate.js';

export const TREND_RANGES = { '7d': 7, '30d': 30, all: null };
const DEFAULT_RANGE = '30d';

export function normalizeRange(range) {
  return Object.prototype.hasOwnProperty.call(TREND_RANGES, range) ? range : DEFAULT_RANGE;
}

export function parseGameStats(gameStats) {
  if (!gameStats) return {};
  if (typeof gameStats === 'object') return gameStats;
  try {
    const parsed = JSON.parse(gameStats);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const toCount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/**
 * @param account   useraccount row ({ xp, level, gameStats }) or null
 * @param aggregates { termMatchingCorrect, avgPronunciationScore } from completed GameSessions
 * @param vocabCount TutorVocabulary terms (0 until the AI Tutor exists)
 */
export function shapeLearning(account, aggregates = {}, vocabCount = 0) {
  const level = Math.max(1, Math.floor(Number(account?.level)) || 1);
  const xp = toCount(account?.xp);
  const avg = aggregates.avgPronunciationScore;
  return {
    wordsLearned: toCount(aggregates.termMatchingCorrect) + toCount(vocabCount),
    gamesPlayed: toCount(parseGameStats(account?.gameStats).games_played),
    xp,
    level,
    xpIntoLevel: xp,
    xpPerLevel: xpForLevel(level),
    avgPronunciationScore: avg === null || avg === undefined || avg === '' || !Number.isFinite(Number(avg))
      ? null
      : Math.round(Number(avg)),
  };
}

/**
 * Practice activities in one UserDailyActivity row (task 003, D6): one per game, tutor
 * session and connected call, plus one if the user chatted with friends that day, plus one
 * for a checked journal entry (journalEntries is at most 1 a day; task 063).
 */
export function countActivities(row) {
  if (!row) return 0;
  return toCount(row.gamesCompleted)
    + toCount(row.tutorSessions)
    + toCount(row.callsCompleted)
    + (toCount(row.chatMessages) > 0 ? 1 : 0)
    + toCount(row.journalEntries);
}

const dateOf = (value) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/**
 * Trend points ending at `today` (the user's local date). 7d/30d: one point per day.
 * all: one point per Monday-started week, from the first active week (or this week) to now.
 * Missing days/weeks are zeros, so the chart always has a continuous axis.
 * Rows dated after `today` (written before the user moved to a zone that is behind)
 * count toward today, so they aren't dropped from any range.
 */
export function buildTrendPoints(rows, range, today) {
  const r = normalizeRange(range);
  const totals = new Map();
  const bucketOf = r === 'all' ? (date) => weekStart(date) : (date) => date;
  let first = null;

  for (const row of rows) {
    const rowDate = dateOf(row.activityDate);
    const date = rowDate > today ? today : rowDate;
    const key = bucketOf(date);
    const point = totals.get(key) ?? { xpEarned: 0, activities: 0 };
    point.xpEarned += toCount(row.xpEarned);
    point.activities += countActivities(row);
    totals.set(key, point);
    if (!first || date < first) first = date;
  }

  let keys;
  if (r === 'all') {
    const lastWeek = weekStart(today);
    const firstWeek = first && first < today ? weekStart(first) : lastWeek;
    keys = dateRange(firstWeek, lastWeek).filter((_, i) => i % 7 === 0);
  } else {
    keys = dateRange(addDays(today, -(TREND_RANGES[r] - 1)), today);
  }

  return {
    range: r,
    bucket: r === 'all' ? 'week' : 'day',
    points: keys.map((date) => ({ date, ...(totals.get(date) ?? { xpEarned: 0, activities: 0 }) })),
  };
}

/** `learning` block of the dashboard summary. 3 queries, run in parallel. */
export async function getLearningProgress(userId) {
  const { QueryTypes } = db.Sequelize;
  const [account, aggregateRows, vocabCount] = await Promise.all([
    db.UserAccount.findByPk(userId, { attributes: ['xp', 'level', 'gameStats'], raw: true }),
    db.sequelize.query(
      `SELECT
         SUM(CASE WHEN gameType = 'term-matching' THEN correct ELSE 0 END) AS termMatchingCorrect,
         AVG(CASE WHEN gameType = 'pronunciation-drill' THEN score END) AS avgPronunciationScore
       FROM GameSession
       WHERE userId = ? AND status = 'completed'`,
      { replacements: [userId], type: QueryTypes.SELECT }
    ),
    // TutorVocabulary arrives with the AI Tutor tasks (data-model.md); until then there are no tutor words.
    db.TutorVocabulary ? db.TutorVocabulary.count({ where: { userId } }) : Promise.resolve(0),
  ]);
  return shapeLearning(account, aggregateRows[0] ?? {}, vocabCount);
}

/** `trends` block of the dashboard summary. 2 queries. */
export async function getTrends(userId, range, { at = new Date() } = {}) {
  const r = normalizeRange(range);
  const profile = await db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true });
  const today = localDateFor(at, profile?.default_time_zone);
  const where = { userId };
  if (r !== 'all') {
    // No upper bound: buildTrendPoints counts rows dated after today toward today.
    where.activityDate = { [db.Sequelize.Op.gte]: addDays(today, -(TREND_RANGES[r] - 1)) };
  }
  const rows = await db.UserDailyActivity.findAll({
    where,
    attributes: ['activityDate', 'xpEarned', 'gamesCompleted', 'tutorSessions', 'callsCompleted', 'chatMessages', 'journalEntries'],
    raw: true,
  });
  return buildTrendPoints(rows, r, today);
}
