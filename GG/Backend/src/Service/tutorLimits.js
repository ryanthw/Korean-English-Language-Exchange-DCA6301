// Per-user daily AI limits (api.md → AI rate limiting; tasks/026-tutor-backend.md, D8–D9).
// Counted per local day in UserDailyActivity (MySQL), so they survive restarts and work across
// Passenger processes:
//   - "tutor": tutor messages (tutorMessages), AI_DAILY_TUTOR_MESSAGES, default 50;
//   - "other": other AI calls such as tutor session start/end (aiOtherCalls), AI_DAILY_OTHER_CALLS, default 20;
//   - "journal": Writing Journal checks (journalChecks), AI_DAILY_JOURNAL_CHECKS, default 3 (task 062).
// The check happens before the AI call; the counter goes up when the result is saved (D9).
import db from '../models/index.js';
import { localDateFor, secondsUntilMidnight } from './localDate.js';
import { recordActivity } from './dailyActivityService.js';

export const AI_LIMIT_COUNTERS = Object.freeze({ tutor: 'tutorMessages', other: 'aiOtherCalls', journal: 'journalChecks' });
const DEFAULT_LIMITS = Object.freeze({ tutor: 50, other: 20, journal: 3 });
const ENV_KEYS = Object.freeze({ tutor: 'AI_DAILY_TUTOR_MESSAGES', other: 'AI_DAILY_OTHER_CALLS', journal: 'AI_DAILY_JOURNAL_CHECKS' });

/** The daily limits from the environment; a missing or invalid value (not a whole number ≥ 1) uses the default. */
export function readAiLimits(env = process.env) {
  const limits = {};
  for (const kind of Object.keys(DEFAULT_LIMITS)) {
    const value = Number(env?.[ENV_KEYS[kind]]);
    limits[kind] = Number.isInteger(value) && value >= 1 ? value : DEFAULT_LIMITS[kind];
  }
  return limits;
}

/** Pure: true if a user with today's counters `row` (or none) may make one more `kind` call. */
export function isWithinLimit(row, kind, limits) {
  if (!(kind in AI_LIMIT_COUNTERS)) throw new TypeError(`tutorLimits: unknown kind "${kind}"`);
  const used = Number(row?.[AI_LIMIT_COUNTERS[kind]] ?? 0) || 0;
  return used < limits[kind];
}

/**
 * Checks the caller's allowance for one more AI call of `kind` ('tutor' | 'other' | 'journal') today.
 * @returns {Promise<null | { retryAfterSeconds: number, limit: number }>} null when allowed.
 */
export async function checkAiAllowance(userId, kind, { at = new Date(), env = process.env } = {}) {
  const limits = readAiLimits(env);
  const profile = await db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true });
  const timeZone = profile?.default_time_zone;
  const row = await db.UserDailyActivity.findOne({
    where: { userId, activityDate: localDateFor(at, timeZone) },
    attributes: Object.values(AI_LIMIT_COUNTERS),
    raw: true,
  });
  if (isWithinLimit(row, kind, limits)) return null;
  return { retryAfterSeconds: secondsUntilMidnight(at, timeZone), limit: limits[kind] };
}

/** The 429 body for a user over their daily limit (api.md → AI rate limiting), same as the tutor's. */
export function rateLimitedBody({ retryAfterSeconds }) {
  return {
    code: 'RATE_LIMITED',
    scope: 'user',
    message: "You've reached today's AI limit. Please come back tomorrow.",
    retryAfterSeconds,
  };
}

/**
 * Counts one successful "other" AI call for the v5 endpoints (assistant, translate). Non-fatal:
 * the user already has their answer, so a failed write is logged and ignored (task 026, D9).
 */
export async function recordAiOtherCall(userId, { record = recordActivity } = {}) {
  try {
    await record(userId, { aiOtherCalls: 1 });
  } catch (err) {
    console.error('[ai-limit] could not record aiOtherCalls:', err?.message || err);
  }
}
