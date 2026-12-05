// Writing Journal (features/writing-journal.md; api.md → "New endpoints — Writing Journal";
// tasks/062-journal-api.md). The controller validates the input; this file does the work.
//
// Rules this file enforces:
// - Identity is the caller's id from the session; another user's entry → 403 (security.md).
// - userId, checkedContent, tokenCount and model never appear in a response.
// - Only the entry text, the target and feedback languages and the level reach the AI (security.md).
// - The daily check limit is read before the AI call and counted after it, with the result, in one
//   transaction. A failed AI call stores and counts nothing (the tutor's D9).
// - Row locks are taken in the order entry → account → today's activity. Locking the account before
//   the activity row is the tutor's review R1 rule (tutorService.lockTodayActivity).

import { Op } from 'sequelize';
import db from '../models/index.js';
import llmGateway from './llmGateway.js';
import { feedbackLanguage, normalizeLanguage, normalizeLevel } from './tutorPrompts.js';
import { AI_LIMIT_COUNTERS, checkAiAllowance, readAiLimits } from './tutorLimits.js';
import { recordActivity } from './dailyActivityService.js';
import { localDateFor } from './localDate.js';
import { addXpToLevel } from './gameConfig.js';

export const MAX_JOURNAL_CHARS = 1000;
export const PREVIEW_CHARS = 120;
export const JOURNAL_PAGE_DEFAULT = 20;
export const JOURNAL_PAGE_MAX = 50;
/** The level used when the profile has none (task 062, P1). */
export const DEFAULT_JOURNAL_LEVEL = 'Beginner';
/** XP for the day's first successful check (task 063); env JOURNAL_DAILY_XP. */
export const DEFAULT_JOURNAL_DAILY_XP = 10;

export class JournalError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code api.md error code
   * @param {string} message
   * @param {object} [extra] extra fields for the error body (details, retryAfterSeconds, scope)
   */
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = 'JournalError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const notFound = (what = 'Journal entry') => new JournalError(404, 'NOT_FOUND', `${what} not found.`);
const profileIncomplete = () =>
  new JournalError(409, 'PROFILE_INCOMPLETE', 'Set your target language in your profile to use the journal.');
const rateLimited = ({ retryAfterSeconds }) =>
  new JournalError(429, 'RATE_LIMITED', "You've used today's journal checks. Please come back tomorrow.", {
    retryAfterSeconds,
    scope: 'user',
  });

// ---------------------------------------------------------------------------------------------
// Pure helpers (exported for tests)

/** The user's local date (YYYY-MM-DD) in their profile time zone; UTC when it's unset. */
export function journalDateFor(timeZone, at = new Date()) {
  return localDateFor(at, timeZone);
}

function parseFeedback(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

const toIso = (value) => (value == null ? null : new Date(value).toISOString());

/** The api.md JournalEntry for a row (model instance or raw). `today` is the owner's local date. */
export function toEntryDto(row, today) {
  const checkedContent = row.checkedContent ?? null;
  return {
    id: row.id,
    entryDate: row.entryDate,
    targetLanguage: row.targetLanguage,
    content: row.content,
    correctedText: row.correctedText ?? null,
    feedback: parseFeedback(row.feedback),
    overallComment: row.overallComment ?? null,
    checkedAt: toIso(row.checkedAt),
    checkCount: Number(row.checkCount ?? 0),
    feedbackStale: checkedContent !== null && row.content !== checkedContent,
    editable: row.entryDate === today,
  };
}

/** The first PREVIEW_CHARS characters (code points, so a character is never cut in half). */
export function previewOf(content) {
  return Array.from(String(content ?? '')).slice(0, PREVIEW_CHARS).join('');
}

/** The api.md JournalEntrySummary for a row. */
export function toSummary(row) {
  return {
    id: row.id,
    entryDate: row.entryDate,
    preview: previewOf(row.content),
    checked: row.checkedAt != null,
    correctionCount: parseFeedback(row.feedback).length,
  };
}

// ---------------------------------------------------------------------------------------------
// DB helpers

async function loadProfile(userId, transaction) {
  return db.UserProfile.findByPk(userId, {
    attributes: ['target_language', 'target_language_proficiency', 'native_language', 'default_time_zone'],
    raw: true,
    transaction,
  });
}

async function checksUsedToday(userId, today, transaction) {
  const row = await db.UserDailyActivity.findOne({
    where: { userId, activityDate: today },
    attributes: [AI_LIMIT_COUNTERS.journal],
    raw: true,
    transaction,
  });
  return Number(row?.[AI_LIMIT_COUNTERS.journal] ?? 0) || 0;
}

const remaining = (used, env) => Math.max(0, readAiLimits(env).journal - used);

async function ownedEntry(userId, id) {
  if (!Number.isInteger(id) || id <= 0) throw notFound();
  const entry = await db.JournalEntry.findByPk(id);
  if (!entry) throw notFound();
  if (entry.userId !== userId) throw new JournalError(403, 'FORBIDDEN', 'This journal entry belongs to another user.');
  return entry;
}

/**
 * Saves `content` as today's entry, creating it if needed. Creating needs the profile's target
 * language (else 409, task 062 P1); it's copied onto the entry and never changes after that.
 */
async function upsertToday(userId, content, profile, today) {
  const existing = await db.JournalEntry.findOne({ where: { userId, entryDate: today } });
  if (existing) return existing.update({ content });

  const targetLanguage = normalizeLanguage(profile?.target_language);
  if (!targetLanguage) throw profileIncomplete();
  try {
    return await db.JournalEntry.create({ userId, entryDate: today, targetLanguage, content });
  } catch (err) {
    // Two first saves at once: the other request created the row; save over it.
    if (err?.name !== 'SequelizeUniqueConstraintError') throw err;
    const row = await db.JournalEntry.findOne({ where: { userId, entryDate: today } });
    if (!row) throw err;
    return row.update({ content });
  }
}

/** JOURNAL_DAILY_XP: a whole number ≥ 0; anything else uses the default. */
export function readJournalDailyXp(env = process.env) {
  const raw = env?.JOURNAL_DAILY_XP;
  if (raw === undefined || raw === null || String(raw).trim() === '') return DEFAULT_JOURNAL_DAILY_XP;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_JOURNAL_DAILY_XP;
}

/**
 * The day's first successful check counts as practice (journalEntries +1: streak and trends) and
 * gives JOURNAL_DAILY_XP once (task 063). The guard is today's UserDailyActivity.journalEntries, not
 * the entry (task 059, J2): re-checks, and a new entry after deleting today's, give nothing.
 * Runs inside the check transaction. The caller has already locked the account and then today's
 * activity row (review R1 order), so the locks taken here are re-entrant and can't deadlock.
 * @param {import('sequelize').Model} entry today's entry, locked in `transaction`
 * @returns {Promise<number>} the XP this check earned
 */
export async function awardFirstCheck(entry, userId, { transaction, env = process.env, at = new Date() }) {
  const today = await db.UserDailyActivity.findOne({
    where: { userId, activityDate: entry.entryDate },
    attributes: ['journalEntries'],
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if ((Number(today?.journalEntries) || 0) > 0) return 0;

  const amount = readJournalDailyXp(env);
  if (amount > 0) {
    const account = await db.UserAccount.findByPk(userId, { attributes: ['id', 'xp', 'level'], transaction, lock: transaction.LOCK.UPDATE });
    if (account) {
      const { xp, level } = addXpToLevel(account.xp, account.level, amount);
      await account.update({ xp, level }, { transaction });
    }
  }
  await recordActivity(userId, { journalEntries: 1, xpEarned: amount }, { transaction, at });
  if (amount > 0) await entry.update({ xpAwarded: true }, { transaction });
  return amount;
}

// ---------------------------------------------------------------------------------------------
// Operations

/** GET /api/journal/today */
export async function getToday(userId, { at = new Date(), env = process.env } = {}) {
  const profile = await loadProfile(userId);
  const today = journalDateFor(profile?.default_time_zone, at);
  const [entry, used] = await Promise.all([
    db.JournalEntry.findOne({ where: { userId, entryDate: today }, raw: true }),
    checksUsedToday(userId, today),
  ]);
  return { date: today, entry: entry ? toEntryDto(entry, today) : null, checksRemaining: remaining(used, env) };
}

/** PUT /api/journal/today. `content` is already trimmed and validated. No AI call. */
export async function saveToday(userId, content, { at = new Date() } = {}) {
  const profile = await loadProfile(userId);
  const today = journalDateFor(profile?.default_time_zone, at);
  const entry = await upsertToday(userId, content, profile, today);
  return { entry: toEntryDto(entry.get({ plain: true }), today) };
}

/**
 * POST /api/journal/today/check. `content`, if given, is already trimmed and validated, and is saved
 * before the check.
 * @param {{ at?: Date, env?: object, gateway?: { generateJournalFeedback: Function }, check?: typeof checkAiAllowance }} [deps]
 */
export async function checkToday(userId, { content } = {}, {
  at = new Date(),
  env = process.env,
  gateway = llmGateway,
  check = checkAiAllowance,
} = {}) {
  const profile = await loadProfile(userId);
  if (!normalizeLanguage(profile?.target_language)) throw profileIncomplete();
  const level = normalizeLevel(profile?.target_language_proficiency) ?? DEFAULT_JOURNAL_LEVEL;
  const today = journalDateFor(profile?.default_time_zone, at);

  // Save first (api.md: "if given: save it, then check"), so a 429 never loses the learner's text:
  // the page sends its latest text with the check instead of a separate PUT.
  let entry = content !== undefined ? await upsertToday(userId, content, profile, today) : null;

  const limited = await check(userId, 'journal', { at, env });
  if (limited) throw rateLimited(limited);

  entry ??= await db.JournalEntry.findOne({ where: { userId, entryDate: today } });
  if (!entry) throw notFound('Today\'s journal entry');

  const text = entry.content;
  const result = await gateway.generateJournalFeedback({
    text,
    targetLanguage: entry.targetLanguage,
    nativeLanguage: feedbackLanguage(profile?.native_language, entry.targetLanguage),
    level,
  });

  return db.sequelize.transaction(async (transaction) => {
    const locked = await db.JournalEntry.findByPk(entry.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked) throw notFound('Today\'s journal entry');

    await db.UserAccount.findByPk(userId, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
    const usedBefore = await db.UserDailyActivity.findOne({
      where: { userId, activityDate: today },
      attributes: [AI_LIMIT_COUNTERS.journal],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    await locked.update({
      correctedText: result.correctedText,
      feedback: result.feedback,
      overallComment: result.overallComment,
      // The text that was checked, so an edit saved during the AI call shows as stale.
      checkedContent: text,
      checkedAt: at,
      checkCount: locked.checkCount + 1,
      tokenCount: result.tokenCount,
      model: result.model,
    }, { transaction });
    await recordActivity(userId, { [AI_LIMIT_COUNTERS.journal]: 1 }, { transaction, at });
    const xpAwarded = await awardFirstCheck(locked, userId, { transaction, env, at });

    const used = (Number(usedBefore?.[AI_LIMIT_COUNTERS.journal] ?? 0) || 0) + 1;
    return {
      entry: toEntryDto(locked.get({ plain: true }), today),
      checksRemaining: remaining(used, env),
      xpAwarded,
    };
  });
}

/** GET /api/journal/entries: newest first, today's included, keyset by entryDate. */
export async function listEntries(userId, { before = null, limit = JOURNAL_PAGE_DEFAULT } = {}) {
  const where = { userId };
  if (before) where.entryDate = { [Op.lt]: before };
  const rows = await db.JournalEntry.findAll({
    where,
    attributes: ['id', 'entryDate', 'content', 'checkedAt', 'feedback'],
    order: [['entryDate', 'DESC']],
    limit: limit + 1,
    raw: true,
  });
  const page = rows.slice(0, limit);
  return {
    entries: page.map(toSummary),
    nextBefore: rows.length > limit ? page[page.length - 1].entryDate : null,
  };
}

/** GET /api/journal/entries/:id */
export async function getEntry(userId, id, { at = new Date() } = {}) {
  const [entry, profile] = await Promise.all([ownedEntry(userId, id), loadProfile(userId)]);
  return { entry: toEntryDto(entry.get({ plain: true }), journalDateFor(profile?.default_time_zone, at)) };
}

/** DELETE /api/journal/entries/:id. The streak and XP the entry earned stay (J1). */
export async function deleteEntry(userId, id) {
  const entry = await ownedEntry(userId, id);
  await entry.destroy();
}
