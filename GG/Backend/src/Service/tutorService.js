// AI Tutor sessions and messages (tasks/026-tutor-backend.md; features/ai-tutor.md; api.md →
// "New endpoints — AI Tutor"). Every model call goes through the LLM Gateway.
//
// Rules this file enforces:
// - Identity is the caller's id from the session; another user's tutor session → 403 (security.md).
// - systemPrompt, contextSummary, tokenCount and userId never appear in a response.
// - Only the conversation, the scenario prompt, the target language, the level and the feedback
//   language reach the AI. No names, emails or other profile fields (security.md).
// - A message's AI call happens outside the transaction; saving both messages, the counts, the XP and
//   the daily activity is one transaction. A failed AI call stores and counts nothing (D9).
// - Row locks are always taken in the same order: session → account → today's activity
//   (lockTodayActivity), so one user's writes queue on their account row.
// Vocabulary, end of session, the recap and the session bonus XP: tasks/031-tutor-vocabulary-summary.md.

import { z } from 'zod';
import db from '../models/index.js';
import llmGateway, { LlmError, MAX_HISTORY_TURNS } from './llmGateway.js';
import { buildSystemPrompt, feedbackLanguage, normalizeLanguage, normalizeLevel } from './tutorPrompts.js';
import { checkAiAllowance } from './tutorLimits.js';
import { recordActivity } from './dailyActivityService.js';
import { localDateFor } from './localDate.js';
import { TUTOR, addXpToLevel, levelBeforeXp } from './gameConfig.js';

export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_SPEECH_DURATION_MS = 10 * 60 * 1000;
export const SESSION_PAGE_DEFAULT = 20;
export const SESSION_PAGE_MAX = 50;
const DIFFICULTY_ORDER = ['Beginner', 'Intermediate', 'Advanced'];
// TutorVocabulary column sizes (MySQL counts characters).
export const MAX_TERM_LENGTH = 100;
export const MAX_TRANSLATION_LENGTH = 255;
export const RECAP_VERSION = 1;
export const RECAP_MAX_WORDS = 10;
// Used when a recap has no AI-written tips (tutor-scenarios.md 5.1). It can appear in a session that
// did have corrections, so it must not say there were none. The Korean is a draft for Dr. Kim's review.
export const FIXED_TIPS = Object.freeze({
  English: 'Great work practicing today! Next time, try longer sentences or a new topic.',
  Korean: '오늘 연습 정말 잘했어요! 다음에는 더 긴 문장이나 새로운 주제에 도전해 보세요.',
});

export class TutorError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code api.md error code
   * @param {string} message
   * @param {object} [extra] extra fields for the error body (details, retryAfterSeconds, scope)
   */
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = 'TutorError';
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

const notFound = (what = 'Tutor session') => new TutorError(404, 'NOT_FOUND', `${what} not found.`);
const notActive = () => new TutorError(409, 'SESSION_NOT_ACTIVE', 'This tutor session has ended.');
const rateLimited = ({ retryAfterSeconds }) =>
  new TutorError(429, 'RATE_LIMITED', "You've reached today's AI tutor limit. Please come back tomorrow.", {
    retryAfterSeconds,
    scope: 'user',
  });

// ---------------------------------------------------------------------------------------------
// Validation (zod). Errors → 400 VALIDATION_ERROR with details.

const startSchema = z.object({
  scenarioId: z.number().int().positive().nullable().optional(),
  voiceEnabled: z.boolean().optional(),
  saveHistory: z.boolean().optional(),
});

const messageSchema = z.object({
  content: z.string().trim().min(1, 'content is required').max(MAX_MESSAGE_LENGTH, `content can be at most ${MAX_MESSAGE_LENGTH} characters`),
  inputMode: z.enum(['text', 'voice']),
  speechDurationMs: z.number().int().min(0).max(MAX_SPEECH_DURATION_MS).optional(),
}).refine((body) => body.speechDurationMs === undefined || body.inputMode === 'voice', {
  message: 'speechDurationMs is only for voice messages',
  path: ['speechDurationMs'],
});

const patchSchema = z.object({
  voiceEnabled: z.boolean().optional(),
  saveHistory: z.boolean().optional(),
}).strict().refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update' });

export function parseBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  throw new TutorError(400, 'VALIDATION_ERROR', 'Invalid request.', {
    details: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
  });
}

export const parseStart = (body) => parseBody(startSchema, body);
export const parseMessage = (body) => parseBody(messageSchema, body);
export const parsePatch = (body) => parseBody(patchSchema, body);

/** Path id → positive integer, or null. */
export function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && String(value) === String(id) ? id : null;
}

/** ?limit&before for GET /sessions. Invalid values fall back to the defaults. */
export function parsePage({ limit, before } = {}) {
  const n = parseId(limit);
  return { limit: n ? Math.min(n, SESSION_PAGE_MAX) : SESSION_PAGE_DEFAULT, before: parseId(before) };
}

// ---------------------------------------------------------------------------------------------
// Response shapes (api.md; task 026 D11). Pure.

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

const iso = (date) => (date ? new Date(date).toISOString() : null);

export function shapeScenario(row) {
  return {
    id: row.id,
    slug: row.slug,
    titleEn: row.title_en,
    titleKo: row.title_ko,
    descriptionEn: row.description_en,
    descriptionKo: row.description_ko,
    targetLanguage: row.targetLanguage,
    difficulty: row.difficulty,
  };
}

export function shapeSession(session, scenario = null) {
  return {
    id: session.id,
    scenario: scenario
      ? { id: scenario.id, slug: scenario.slug, titleEn: scenario.title_en, titleKo: scenario.title_ko }
      : null,
    targetLanguage: session.targetLanguage,
    proficiencyLevel: session.proficiencyLevel,
    status: session.status,
    messageCount: session.messageCount,
    xpEarned: session.xpEarned,
    saveHistory: Boolean(session.saveHistory),
    voiceEnabled: Boolean(session.voiceEnabled),
    summary: parseJson(session.summary, null),
    startedAt: iso(session.startedAt),
    endedAt: iso(session.endedAt),
  };
}

export function shapeMessage(message) {
  const feedback = parseJson(message.feedback, []);
  return {
    id: message.id,
    role: message.role,
    inputMode: message.inputMode ?? null,
    content: message.content,
    correctedText: message.correctedText ?? null,
    feedback: Array.isArray(feedback) ? feedback : [],
    createdAt: iso(message.createdAt),
  };
}

/** The gateway's history from stored messages, oldest first: only role and content, last 12. */
export function buildHistory(messages) {
  return messages.slice(-MAX_HISTORY_TURNS).map((m) => ({ role: m.role, content: m.content }));
}

/** Ask for a new running summary once the oldest stored turn is about to leave the 12-turn window (G11, D6). */
export const shouldSummarize = (storedMessageCount) => storedMessageCount >= MAX_HISTORY_TURNS;

/** Tutor XP for one answered message, after the daily cap (ai-tutor.md Behavior 5). */
export function messageXp(tutorXpToday, config = TUTOR) {
  const room = Math.max(0, config.tutorDailyXpCap - (Number(tutorXpToday) || 0));
  return Math.min(config.tutorXpPerMessage, room);
}

/** The session bonus for a session with `messageCount` learner messages, after the daily cap (Behavior 5). */
export function sessionBonusXp(messageCount, tutorXpToday, config = TUTOR) {
  if ((Number(messageCount) || 0) < config.tutorSessionBonusMinMessages) return 0;
  const room = Math.max(0, config.tutorDailyXpCap - (Number(tutorXpToday) || 0));
  return Math.min(config.tutorSessionBonusXp, room);
}

// ---------------------------------------------------------------------------------------------
// Vocabulary and recap (task 031). Pure.

const cleanText = (value) => (typeof value === 'string' ? value.trim().normalize('NFC') : '');
const charCount = (text) => [...text].length;
const termKey = (term) => term.toLowerCase();

/**
 * The model's newVocabulary, safe to store: trimmed, NFC, without blank or over-long items (D3) and
 * without repeats (the unique key ignores case). A bad word never costs the learner their turn.
 */
export function cleanVocabulary(items) {
  const seen = new Set();
  const clean = [];
  for (const item of Array.isArray(items) ? items : []) {
    const term = cleanText(item?.term);
    const translation = cleanText(item?.translation);
    if (!term || !translation) continue;
    if (charCount(term) > MAX_TERM_LENGTH || charCount(translation) > MAX_TRANSLATION_LENGTH) continue;
    if (seen.has(termKey(term))) continue;
    seen.add(termKey(term));
    clean.push({ term, translation });
  }
  return clean;
}

/** The model's usedVocabulary, cleaned the same way. */
export function cleanUsedTerms(terms) {
  const unique = new Map();
  for (const value of Array.isArray(terms) ? terms : []) {
    const term = cleanText(value);
    if (term && charCount(term) <= MAX_TERM_LENGTH && !unique.has(termKey(term))) unique.set(termKey(term), term);
  }
  return [...unique.values()];
}

/**
 * One atomic upsert. A term already stored only gets timesSeen and lastSeenAt: its first sessionId and
 * translation stay, and seeing it again doesn't touch mastered.
 * Bind parameters, not replacements: Sequelize formats Date replacements in the server's local time
 * zone (EST in production) but bind values in UTC like model writes, and /end compares lastSeenAt
 * with TutorSession.startedAt (D6KELE-78).
 */
export function buildVocabularyUpsert({ userId, sessionId, language, term, translation, at }) {
  const sql =
    'INSERT INTO TutorVocabulary (userId, sessionId, term, translation, language, timesSeen, mastered, lastSeenAt, createdAt, updatedAt) ' +
    'VALUES ($userId, $sessionId, $term, $translation, $language, 1, 0, $at, $at, $at) ' +
    'ON DUPLICATE KEY UPDATE timesSeen = timesSeen + 1, lastSeenAt = $at, updatedAt = $at';
  return { sql, bind: { userId, sessionId, term, translation, language, at } };
}

export function shapeVocabulary(row) {
  return {
    term: row.term,
    translation: row.translation,
    language: row.language,
    timesSeen: row.timesSeen,
    mastered: Boolean(row.mastered),
    lastSeenAt: iso(row.lastSeenAt),
  };
}

/** ?mastered=true|false → a boolean. Anything else means no filter (like parsePage). */
export function parseMasteredFilter(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Every feedback item of the stored learner messages, oldest first. Items that aren't objects are
 * dropped, so one bad stored value can't make every /end fail.
 */
export function feedbackItemsOf(messages) {
  return messages.flatMap((message) => {
    const items = parseJson(message.feedback, []);
    return Array.isArray(items) ? items.filter(isPlainObject) : [];
  });
}

export function countCorrections(feedbackItems) {
  const counts = { grammar: 0, vocabulary: 0, spelling: 0 };
  for (const item of feedbackItems) {
    if (isPlainObject(item) && Object.hasOwn(counts, item.type)) counts[item.type] += 1;
  }
  return counts;
}

/**
 * True if the learner's message contains `term` (NFC, ignoring case), so the model can't mark a word
 * mastered that the learner never wrote. A Korean term in dictionary form is matched by its stem,
 * because conjugations keep it: 먹다 → 먹 (먹었어요), 공부하다 → 공부 (공부해요). Irregular stems
 * (듣다 → 들어요) don't match; a missed mastery is safer than a false one.
 */
export function wasUsedIn(term, text) {
  const haystack = termKey(cleanText(text));
  const needle = termKey(cleanText(term));
  if (!needle || !haystack) return false;
  if (haystack.includes(needle)) return true;
  if (!/[\uAC00-\uD7A3]다$/u.test(needle)) return false;
  const stem = needle.endsWith('하다') && charCount(needle) > 2 ? needle.slice(0, -2) : needle.slice(0, -1);
  return stem.length > 0 && haystack.includes(stem);
}

export const fixedTip = (language) => FIXED_TIPS[language] ?? FIXED_TIPS.English;

/**
 * The recap stored in TutorSession.summary (tutor-scenarios.md 5.1–5.2). Words and counts come from
 * the database; only commonMistakes and tips come from the AI (`ai`, null when no call was made).
 */
export function buildRecap({ session, scenario, xpEarned, bonusXp = 0, endedAt, feedbackItems, words, ai, language }) {
  const tips = (ai?.tips ?? []).filter((tip) => cleanText(tip));
  return {
    version: RECAP_VERSION,
    scenario: scenario ? { slug: scenario.slug, titleEn: scenario.title_en, titleKo: scenario.title_ko } : null,
    targetLanguage: session.targetLanguage,
    proficiencyLevel: session.proficiencyLevel,
    stats: {
      learnerMessages: session.messageCount,
      durationMinutes: Math.max(0, Math.round((new Date(endedAt) - new Date(session.startedAt)) / 60000)),
      xpEarned,
      // The session bonus inside xpEarned (0 under 5 messages or at the daily cap), for the XP split (task 072).
      bonusXp,
      corrections: countCorrections(feedbackItems),
    },
    newVocabulary: words.slice(0, RECAP_MAX_WORDS).map(({ term, translation, timesSeen }) => ({ term, translation, timesSeen })),
    commonMistakes: ai?.commonMistakes ?? [],
    tips: tips.length ? tips : [fixedTip(language)],
  };
}

// ---------------------------------------------------------------------------------------------
// DB helpers

const scenarioSummaryAttributes = ['id', 'slug', 'title_en', 'title_ko'];

async function loadProfile(userId, transaction) {
  return db.UserProfile.findByPk(userId, {
    attributes: ['target_language', 'target_language_proficiency', 'native_language', 'default_time_zone'],
    raw: true,
    transaction,
  });
}

async function ownedSession(userId, rawId, { transaction, lock } = {}) {
  const id = parseId(rawId);
  if (!id) throw notFound();
  const session = await db.TutorSession.findByPk(id, { transaction, lock });
  if (!session) throw notFound();
  if (session.userId !== userId) throw new TutorError(403, 'FORBIDDEN', 'This tutor session belongs to another user.');
  return session;
}

async function scenarioSummary(scenarioId, transaction) {
  if (!scenarioId) return null;
  return db.TutorScenario.findByPk(scenarioId, { attributes: scenarioSummaryAttributes, raw: true, transaction });
}

/**
 * Adds tutor XP to useraccount with the level-up rule, row locked inside `transaction`. Returns the
 * new { xp, level }, or null when nothing was added.
 */
async function addAccountXp(userId, amount, transaction) {
  if (amount <= 0) return null;
  const account = await db.UserAccount.findByPk(userId, { attributes: ['id', 'xp', 'level'], transaction, lock: transaction.LOCK.UPDATE });
  if (!account) return null;
  const { xp, level } = addXpToLevel(account.xp, account.level, amount);
  await account.update({ xp, level }, { transaction });
  return { xp, level };
}

/**
 * Locks the caller's account row, then their UserDailyActivity row for `activityDate`, and returns
 * its tutorXpEarned (0 if there is no row yet). Review R1: a locking read of a missing row takes a
 * gap lock, and two transactions holding it deadlock when each then inserts the row. Locking the
 * account first means only one such transaction per user gets this far at a time. Any other insert
 * into UserDailyActivity (or TutorVocabulary, TutorSession) needs a shared lock on the account row
 * for its foreign key check, so it waits too, before it can reach the gap.
 */
export async function lockTodayActivity(userId, activityDate, transaction) {
  await db.UserAccount.findByPk(userId, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
  const row = await db.UserDailyActivity.findOne({
    where: { userId, activityDate },
    attributes: ['tutorXpEarned'],
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  return row?.tutorXpEarned ?? 0;
}

/**
 * Saves one turn's vocabulary inside the message transaction. Mastery runs first, so a word first
 * introduced in this turn can't be mastered by this turn (AC1: "on a later turn"), and it's an UPDATE,
 * so it never creates a row. Terms are upserted in sorted order so concurrent turns lock in one order.
 */
async function saveTurnVocabulary({ userId, sessionId, language, newWords, usedTerms, at }, transaction) {
  if (usedTerms.length) {
    await db.TutorVocabulary.update(
      { mastered: true },
      { where: { userId, language, term: usedTerms, mastered: false }, transaction },
    );
  }
  const sorted = [...newWords].sort((a, b) => (termKey(a.term) < termKey(b.term) ? -1 : 1));
  for (const { term, translation } of sorted) {
    const { sql, bind } = buildVocabularyUpsert({ userId, sessionId, language, term, translation, at });
    await db.sequelize.query(sql, { bind, transaction });
  }
}

// ---------------------------------------------------------------------------------------------
// Operations

/** GET /api/tutor/scenarios: active scenarios for the caller's target language. [] if none is set. */
export async function listScenarios(userId) {
  const profile = await loadProfile(userId);
  const target = normalizeLanguage(profile?.target_language);
  if (!target) return [];
  const rows = await db.TutorScenario.findAll({ where: { isActive: true, targetLanguage: target }, order: [['id', 'ASC']], raw: true });
  const rank = (d) => (DIFFICULTY_ORDER.indexOf(d) + 1) || DIFFICULTY_ORDER.length + 1;
  return rows.sort((a, b) => rank(a.difficulty) - rank(b.difficulty) || a.id - b.id).map(shapeScenario);
}

/** POST /api/tutor/sessions: creates the session with the tutor's opening line. */
export async function startSession(userId, body, { at = new Date() } = {}) {
  const input = parseStart(body);
  const profile = await loadProfile(userId);
  const target = normalizeLanguage(profile?.target_language);
  const level = normalizeLevel(profile?.target_language_proficiency);
  if (!target || !level) {
    throw new TutorError(400, 'VALIDATION_ERROR', 'Complete your profile (target language and level) to use the AI tutor.', {
      details: [{ path: 'profile', message: 'target_language and target_language_proficiency are required' }],
    });
  }

  let scenario = null;
  if (input.scenarioId) {
    scenario = await db.TutorScenario.findOne({ where: { id: input.scenarioId, isActive: true }, raw: true });
    if (!scenario || scenario.targetLanguage !== target) throw notFound('Scenario');
  }

  const limited = await checkAiAllowance(userId, 'other', { at });
  if (limited) throw rateLimited(limited);

  const turn = await llmGateway.generateTutorTurn({
    systemPrompt: buildSystemPrompt({ targetLanguage: target, nativeLanguage: profile.native_language, level, scenarioPrompt: scenario?.systemPrompt }),
    targetLanguage: target,
    level,
    nativeLanguage: feedbackLanguage(profile.native_language, target),
    history: [],
    contextSummary: null,
    summarizeOlder: false,
    inputMode: 'text',
    userText: null,
  });

  return db.sequelize.transaction(async (transaction) => {
    const session = await db.TutorSession.create({
      userId,
      scenarioId: scenario?.id ?? null,
      targetLanguage: target,
      proficiencyLevel: level,
      saveHistory: input.saveHistory ?? true,
      voiceEnabled: input.voiceEnabled ?? false,
      startedAt: at,
    }, { transaction });
    const opening = await db.TutorMessage.create({
      sessionId: session.id,
      role: 'assistant',
      content: turn.reply,
      tokenCount: turn.tokenCount,
    }, { transaction });
    await recordActivity(userId, { aiOtherCalls: 1 }, { transaction, at });
    return { session: shapeSession(session, scenario), openingMessage: shapeMessage(opening) };
  });
}

/** GET /api/tutor/sessions: the caller's sessions, newest first. */
export async function listSessions(userId, query = {}) {
  const { limit, before } = parsePage(query);
  const where = { userId };
  if (before) where.id = { [db.Sequelize.Op.lt]: before };
  const sessions = await db.TutorSession.findAll({
    where,
    order: [['id', 'DESC']],
    limit,
    include: [{ model: db.TutorScenario, as: 'scenario', attributes: scenarioSummaryAttributes }],
  });
  return sessions.map((s) => shapeSession(s, s.scenario));
}

/** GET /api/tutor/sessions/:id: the session and its messages, oldest first. */
export async function getSession(userId, rawId) {
  const session = await ownedSession(userId, rawId);
  const [scenario, messages] = await Promise.all([
    scenarioSummary(session.scenarioId),
    db.TutorMessage.findAll({ where: { sessionId: session.id }, order: [['id', 'ASC']], raw: true }),
  ]);
  return { session: shapeSession(session, scenario), messages: messages.map(shapeMessage) };
}

/** POST /api/tutor/sessions/:id/messages: one learner message and the tutor's reply. */
export async function sendMessage(userId, rawId, body, { at = new Date() } = {}) {
  const input = parseMessage(body);
  const session = await ownedSession(userId, rawId);
  if (session.status !== 'active') throw notActive();

  const limited = await checkAiAllowance(userId, 'tutor', { at });
  if (limited) throw rateLimited(limited);

  const [profile, scenario, recent, storedCount] = await Promise.all([
    loadProfile(userId),
    session.scenarioId ? db.TutorScenario.findByPk(session.scenarioId, { attributes: ['systemPrompt'], raw: true }) : null,
    db.TutorMessage.findAll({
      where: { sessionId: session.id },
      attributes: ['role', 'content'],
      order: [['id', 'DESC']],
      limit: MAX_HISTORY_TURNS,
      raw: true,
    }),
    db.TutorMessage.count({ where: { sessionId: session.id } }),
  ]);
  const summarizeOlder = shouldSummarize(storedCount);

  const turn = await llmGateway.generateTutorTurn({
    systemPrompt: buildSystemPrompt({
      targetLanguage: session.targetLanguage,
      nativeLanguage: profile?.native_language,
      level: session.proficiencyLevel,
      scenarioPrompt: scenario?.systemPrompt,
    }),
    targetLanguage: session.targetLanguage,
    level: session.proficiencyLevel,
    nativeLanguage: feedbackLanguage(profile?.native_language, session.targetLanguage),
    history: buildHistory(recent.reverse()),
    contextSummary: session.contextSummary,
    summarizeOlder,
    inputMode: input.inputMode,
    userText: input.content,
  });

  const newWords = cleanVocabulary(turn.newVocabulary);
  const skippedWords = (turn.newVocabulary?.length ?? 0) - newWords.length;
  if (skippedWords > 0) console.warn(`[tutor] skipped ${skippedWords} unusable vocabulary item(s) in session ${session.id}`);

  return db.sequelize.transaction(async (transaction) => {
    const locked = await db.TutorSession.findByPk(session.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked || locked.status !== 'active') throw notActive();

    const tutorXpToday = await lockTodayActivity(userId, localDateFor(at, profile?.default_time_zone), transaction);
    const xp = messageXp(tutorXpToday);
    const firstLearnerMessage = locked.messageCount === 0;

    const userMessage = await db.TutorMessage.create({
      sessionId: locked.id,
      role: 'user',
      inputMode: input.inputMode,
      content: input.content,
      speechDurationMs: input.inputMode === 'voice' ? input.speechDurationMs ?? null : null,
      correctedText: turn.correctedText,
      feedback: turn.feedback,
    }, { transaction });
    const reply = await db.TutorMessage.create({
      sessionId: locked.id,
      role: 'assistant',
      content: turn.reply,
      tokenCount: turn.tokenCount,
    }, { transaction });

    await locked.update({
      messageCount: locked.messageCount + 1,
      xpEarned: locked.xpEarned + xp,
      ...(summarizeOlder && turn.contextSummary ? { contextSummary: turn.contextSummary } : {}),
    }, { transaction });
    await saveTurnVocabulary({
      userId,
      sessionId: locked.id,
      language: locked.targetLanguage,
      newWords,
      usedTerms: cleanUsedTerms(turn.usedVocabulary).filter((term) => wasUsedIn(term, input.content)),
      at,
    }, transaction);
    await addAccountXp(userId, xp, transaction);
    await recordActivity(userId, {
      tutorMessages: 1,
      tutorSessions: firstLearnerMessage ? 1 : 0,
      xpEarned: xp,
      tutorXpEarned: xp,
      // Voice only (task 033): the browser-reported duration, already validated by parseMessage
      // (an integer, 0..MAX_SPEECH_DURATION_MS). No audio reaches the server; recordActivity drops 0.
      speakingSeconds: input.inputMode === 'voice' ? Math.round((input.speechDurationMs ?? 0) / 1000) : 0,
    }, { transaction, at });

    return {
      userMessage: shapeMessage(userMessage),
      reply: shapeMessage(reply),
      newVocabulary: newWords,
      xpEarned: xp,
    };
  });
}

/**
 * POST /api/tutor/sessions/:id/end. At most one AI call, outside any transaction. If the call can't
 * run (the daily "other" limit, or the AI fails), the session still ends with the fixed tip and no
 * commonMistakes, so the learner is never stuck in it (task 031 D2, changed in review R2).
 * Everything else is one transaction that re-checks the session under its lock, so two requests at
 * the same moment save one recap and one bonus (D7).
 */
export async function endSession(userId, rawId, { at = new Date() } = {}) {
  const session = await ownedSession(userId, rawId);
  if (session.status !== 'active') throw notActive();
  const messageCountRead = session.messageCount;

  const [profile, learnerMessages] = await Promise.all([
    loadProfile(userId),
    db.TutorMessage.findAll({ where: { sessionId: session.id, role: 'user' }, attributes: ['feedback'], raw: true }),
  ]);
  const language = feedbackLanguage(profile?.native_language, session.targetLanguage);
  const feedbackForAi = feedbackItemsOf(learnerMessages);
  const ai = feedbackForAi.length > 0 ? await summarize(userId, session, language, feedbackForAi, at) : null;

  return db.sequelize.transaction(async (transaction) => {
    const locked = await db.TutorSession.findByPk(session.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked || locked.status !== 'active') throw notActive();

    const scenario = await scenarioSummary(locked.scenarioId, transaction);
    let levels = {};

    if (locked.messageCount === 0) {
      await locked.update({ status: 'abandoned', summary: null, endedAt: at }, { transaction }); // G7 (a)
    } else {
      // The locked row wins over what was read before the AI call. messageCount only grows with a
      // saved learner message, so while it is unchanged the first read is still complete (R8).
      let feedbackItems = feedbackForAi;
      let aiPart = ai;
      if (locked.messageCount !== messageCountRead) {
        const messages = await db.TutorMessage.findAll({ where: { sessionId: locked.id, role: 'user' }, attributes: ['feedback'], raw: true, transaction });
        feedbackItems = feedbackItemsOf(messages);
        // The AI never saw the new feedback, so its half would disagree with the counts (R4).
        if (feedbackItems.length !== feedbackForAi.length) aiPart = null;
      }
      const tutorXpToday = locked.messageCount >= TUTOR.tutorSessionBonusMinMessages
        ? await lockTodayActivity(userId, localDateFor(at, profile?.default_time_zone), transaction)
        : 0;
      const bonus = sessionBonusXp(locked.messageCount, tutorXpToday);
      // Every word seen since the session started, repeats included (R6). The recap is saved now, so
      // later sessions don't change it; two sessions open at once in one language share their words.
      const words = await db.TutorVocabulary.findAll({
        where: { userId, language: locked.targetLanguage, lastSeenAt: { [db.Sequelize.Op.gte]: locked.startedAt } },
        order: [['lastSeenAt', 'DESC'], ['id', 'DESC']],
        limit: RECAP_MAX_WORDS,
        raw: true,
        transaction,
      });
      const xpEarned = locked.xpEarned + bonus;
      await locked.update({
        status: 'completed',
        endedAt: at,
        xpEarned,
        summary: JSON.stringify(buildRecap({
          session: locked,
          scenario,
          xpEarned,
          bonusXp: bonus,
          endedAt: at,
          feedbackItems,
          words,
          ai: aiPart,
          language,
        })),
      }, { transaction });
      const account = (await addAccountXp(userId, bonus, transaction))
        ?? await db.UserAccount.findByPk(userId, { attributes: ['xp', 'level'], raw: true, transaction });
      await recordActivity(userId, { xpEarned: bonus, tutorXpEarned: bonus }, { transaction, at });
      // The whole session's XP, messages and bonus, so a level crossed mid-chat counts too (task 072).
      if (account) {
        levels = { levelBefore: levelBeforeXp(account.xp, account.level, xpEarned), levelAfter: account.level };
      }
    }

    // Last: the recap above reads these messages (tutor-scenarios.md 5.1).
    if (!locked.saveHistory) await db.TutorMessage.destroy({ where: { sessionId: locked.id }, transaction });

    return { session: shapeSession(locked, scenario), ...levels };
  });
}

/**
 * The AI half of the recap, or null when the call can't run: the daily "other" limit is reached or
 * the gateway fails (R2). A successful call is counted at once in its own write, so it counts even
 * if this request then loses a race to another /end (R5).
 */
async function summarize(userId, session, language, feedbackItems, at) {
  if (await checkAiAllowance(userId, 'other', { at })) return null;
  let ai;
  try {
    ai = await llmGateway.generateSessionSummary({
      targetLanguage: session.targetLanguage,
      level: session.proficiencyLevel,
      nativeLanguage: language,
      feedbackItems,
    });
  } catch (err) {
    if (!(err instanceof LlmError)) throw err;
    console.warn(`[tutor] session ${session.id} ended without an AI summary (${err.code})`);
    return null;
  }
  await recordActivity(userId, { aiOtherCalls: 1 }, { at });
  return ai;
}

/** GET /api/tutor/vocabulary: the caller's words, most recently seen first. */
export async function listVocabulary(userId, query = {}) {
  const mastered = parseMasteredFilter(query.mastered);
  const rows = await db.TutorVocabulary.findAll({
    where: { userId, ...(mastered === null ? {} : { mastered }) },
    order: [['lastSeenAt', 'DESC'], ['id', 'DESC']],
    raw: true,
  });
  return rows.map(shapeVocabulary);
}

/** PATCH /api/tutor/sessions/:id { voiceEnabled?, saveHistory? }. */
export async function updateSession(userId, rawId, body) {
  const changes = parsePatch(body);
  const session = await ownedSession(userId, rawId);
  await session.update(changes);
  return { session: shapeSession(session, await scenarioSummary(session.scenarioId)) };
}

/** DELETE /api/tutor/sessions/:id: removes the session and its messages (vocabulary is kept). */
export async function deleteSession(userId, rawId) {
  const session = await ownedSession(userId, rawId);
  await session.destroy();
}
