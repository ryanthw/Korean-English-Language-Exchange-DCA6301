// Dashboard "For you" recommendations (task 005; home-dashboard.md → Recommendation rules
// and Integration contract). Rules run on every dashboard load (no AI, no caching).
// The rules are pure (buildRecommendations); the DB layer only gathers the facts they need.
import db from '../models/index.js';
import { DASHBOARD } from './gameConfig.js';
import { localDateFor } from './localDate.js';
import { findMatches, languageFitGroups } from './matchingService.js';

const HOUR_MS = 60 * 60 * 1000;
export const MAX_CARDS = 5;
export const MIN_CARDS = 3;
export const MAX_KEY_LENGTH = 100;
// Every key buildRecommendations can produce (home-dashboard.md → Recommendation keys).
const KEY_PATTERN = /^(?:(?:meeting|say-hi|badge|quest):\d+|streak|tutor|find-partner|weak-pronunciation|play-today|journal-today)$/;

const card = (key, priority, reasonKey, params, route) => ({ key, priority, reasonKey, params, action: { route } });

const ratio = (progress, goal) => (goal > 0 ? progress / goal : 0);

/** Next badges with a known goal and something left to do, best progress first. */
function badgeCandidates(nextBadges) {
  return (nextBadges ?? [])
    .filter((b) => b.goal > 0 && b.goal - b.progress > 0)
    .sort((a, b) => ratio(b.progress, b.goal) - ratio(a.progress, a.goal));
}

const badgeCard = (b) => card(`badge:${b.badgeId}`, 6, 'badgeClose', {
  badge: b.name,
  remaining: b.goal - b.progress,
  criteriaType: b.criteriaType ?? '',
}, '/games');

// `name`: the first name of the Matchmaking Service's top match (task 028), when the facts have one.
const findPartnerCard = (name) => card('find-partner', 5, 'findPartner', name ? { name } : {}, '/discover');

/**
 * The 10 rules in priority order. Each returns its candidate cards, best first;
 * at most one per rule is shown (the first one that isn't dismissed).
 */
const RULES = [
  // 1. A meeting starts within meetingSoonHours.
  (f, c, now) => (f.meetings ?? [])
    .map((m) => ({ m, ms: new Date(m.startsAt).getTime() - now.getTime() }))
    .filter(({ ms }) => Number.isFinite(ms) && ms >= 0 && ms <= c.meetingSoonHours * HOUR_MS)
    .sort((a, b) => a.ms - b.ms)
    .map(({ m, ms }) => card(`meeting:${m.id}`, 1, 'meetingSoon', {
      name: m.partner?.firstName ?? '',
      hours: Math.max(1, Math.ceil(ms / HOUR_MS)),
    }, '/schedule')),

  // 2. A streak of ≥ 2 days and nothing practiced yet today.
  (f) => (f.streak?.days >= 2 && !f.streak.practicedToday
    ? [card('streak', 2, 'streakAtRisk', { days: f.streak.days }, '/games')]
    : []),

  // 3. A friend is online (most recently active first).
  (f) => (f.onlineFriends ?? []).map((friend) =>
    card(`say-hi:${friend.id}`, 3, 'sayHi', { name: friend.firstName }, `/chat/${friend.id}`)),

  // 4. No friend online and no tutor session today (only while the tutor UI exists).
  (f, c) => (c.tutorEnabled && !(f.onlineFriends?.length) && !(f.today?.tutorSessions > 0)
    ? [card('tutor', 4, 'tryTutor', {}, '/tutor')]
    : []),

  // 5. No accepted friends.
  (f) => (!(f.friendsCount > 0) ? [findPartnerCard(f.topMatchName)] : []),

  // 6. A badge at least badgeCloseRatio complete.
  (f, c) => badgeCandidates(f.nextBadges)
    .filter((b) => ratio(b.progress, b.goal) >= c.badgeCloseRatio)
    .map(badgeCard),

  // 7. Average pronunciation score below the threshold over a full window of drills.
  (f, c) => {
    const scores = (f.recentDrillScores ?? []).slice(0, c.weakPronunciationWindow).map(Number);
    if (scores.length < c.weakPronunciationWindow || scores.some((s) => !Number.isFinite(s))) return [];
    const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    return avg < c.weakPronunciationScore
      ? [card('weak-pronunciation', 7, 'weakPronunciation', { score: Math.round(avg) }, '/games')]
      : [];
  },

  // 8. An active quest that isn't completed (closest to done first).
  (f) => (f.quests ?? []).map((q) =>
    card(`quest:${q.questId}`, 8, 'questActive', { quest: q.title, progress: q.progress, goal: q.goal }, '/games')),

  // 9. No game played today.
  (f) => (!(f.today?.gamesCompleted > 0) ? [card('play-today', 9, 'playGameToday', {}, '/games')] : []),

  // 10. No checked journal entry today (Writing Journal, task 066). Priority 8, so it ranks above play-today.
  (f) => (!(f.today?.journalEntries > 0) ? [card('journal-today', 8, 'journalToday', {}, '/journal')] : []),
];

/**
 * Turns the facts into 0–5 cards, highest priority first, without dismissed keys.
 * Below MIN_CARDS it fills with the closest badge at any ratio, then find-partner even
 * with friends. It never re-adds play-today, since finishing a game must remove it
 * (task 005 plan, Q1).
 */
export function buildRecommendations(facts, config, now = new Date()) {
  const dismissed = new Set(facts.dismissedKeys ?? []);
  const firstOpen = (candidates) => candidates.find((c) => !dismissed.has(c.key));

  const cards = [];
  for (const rule of RULES) {
    const chosen = firstOpen(rule(facts, config, now));
    if (chosen) cards.push(chosen);
  }

  const has = (reasonKey) => cards.some((c) => c.reasonKey === reasonKey);
  const fillers = [
    () => (has('badgeClose') ? null : firstOpen(badgeCandidates(facts.nextBadges).map(badgeCard))),
    () => (has('findPartner') ? null : firstOpen([findPartnerCard(facts.topMatchName)])),
  ];
  for (const filler of fillers) {
    if (cards.length >= MIN_CARDS) break;
    const extra = filler();
    if (extra) cards.push(extra);
  }

  return cards.sort((a, b) => a.priority - b.priority).slice(0, MAX_CARDS);
}

/** v5's quest reset rule (questRoutes.js → shouldReset), read-only, so this agrees with the quests page. */
export function questNeedsReset(resetType, lastResetAt, now = new Date()) {
  if (resetType === 'permanent' || !lastResetAt) return false;
  const last = new Date(lastResetAt);
  if (resetType === 'daily') return now.toDateString() !== last.toDateString();
  if (resetType === 'weekly') return now - last >= 7 * 24 * HOUR_MS;
  return false;
}

/**
 * Active quests the user hasn't completed, closest to done first. `rows` join each active
 * individual quest with the user's progress (null columns when they have no row yet).
 * The daily reset uses the server's local date, like v5's quests page, while rule 9 uses
 * the user's time zone. Keep this in step with questRoutes.js; don't change one alone.
 */
export function openQuests(rows, now = new Date()) {
  return (rows ?? [])
    .map((r) => {
      const reset = questNeedsReset(r.resetType, r.lastResetAt, now);
      return {
        questId: r.questId,
        title: r.title,
        goal: Number(r.goal),
        progress: reset ? 0 : Number(r.progress ?? 0),
        completed: reset ? false : Boolean(r.completed),
      };
    })
    .filter((q) => !q.completed && q.goal > 0 && q.progress < q.goal)
    .sort((a, b) => ratio(b.progress, b.goal) - ratio(a.progress, a.goal) || a.goal - b.goal || a.questId - b.questId)
    .map(({ questId, title, goal, progress }) => ({ questId, title, goal, progress }));
}

/** The dismiss key from the URL: trimmed, ≤ 100 characters and one of the card key shapes. Returns null when invalid. */
export function validateKey(key) {
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed.length <= MAX_KEY_LENGTH && KEY_PATTERN.test(trimmed) ? trimmed : null;
}

const ONLINE_FRIENDS_LIMIT = 5; // enough that dismissing one friend's card shows the next

/** Accepted friends with a live session touched in the last onlineWindowMinutes, most recent first. */
async function findOnlineFriends(userId, at, config) {
  // Bind parameters, not replacements: Sequelize formats Date replacements in the server's
  // local time zone but bind values (and model writes such as Session.updatedAt) in UTC.
  return db.sequelize.query(
    `SELECT ua.id, ua.firstName, MAX(s.updatedAt) AS lastSeen
       FROM FriendRequest fr
       JOIN Session s
         ON s.userId = CASE WHEN fr.requesterId = $userId THEN fr.recipientId ELSE fr.requesterId END
       JOIN useraccount ua ON ua.id = s.userId
      WHERE fr.status = 'accepted'
        AND (fr.requesterId = $userId OR fr.recipientId = $userId)
        AND s.userId <> $userId
        AND s.expires > $at
        AND s.updatedAt >= $since
      GROUP BY ua.id, ua.firstName
      ORDER BY lastSeen DESC, ua.id
      LIMIT ${ONLINE_FRIENDS_LIMIT}`,
    {
      bind: {
        userId,
        at,
        since: new Date(at.getTime() - config.onlineWindowMinutes * 60 * 1000),
      },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
}

/**
 * Rule 5's name: the first name of the user's top match (task 028) among partners with a
 * language fit, swaps first (task 042), looked up only when the user has no friends. A failure
 * never breaks the dashboard: the card just has no name.
 */
async function findTopMatchName(userId, friendsCount, at) {
  if (friendsCount > 0) return null;
  try {
    const { viewer, matches } = await findMatches(userId, { at });
    const [swaps, oneWay] = languageFitGroups(viewer ?? {}, matches);
    return (swaps[0] ?? oneWay[0])?.firstName || null;
  } catch (error) {
    console.warn('[recommendations] top match lookup failed:', error.message);
    return null;
  }
}

/**
 * Gathers what the rules need beyond the summary sections. A fixed number of queries
 * (6–7, run in parallel after the time zone, plus the Matchmaking Service's 4 when the user
 * has no friends), whatever the user's data.
 */
export async function loadFacts(userId, sections = {}, { at = new Date(), config = DASHBOARD } = {}) {
  const { Op, QueryTypes } = db.Sequelize;
  const nextBadges = sections.milestones?.next ?? [];
  const badgeIds = nextBadges.map((b) => b.badgeId);

  const profile = await db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true });
  const today = localDateFor(at, profile?.default_time_zone);

  const friendsCount = sections.social?.friends ?? 0;
  const [todayRow, onlineFriends, drills, questRows, badges, dismissals, topMatchName] = await Promise.all([
    db.UserDailyActivity.findOne({
      where: { userId, activityDate: today },
      attributes: ['gamesCompleted', 'tutorSessions', 'journalEntries'],
      raw: true,
    }),
    findOnlineFriends(userId, at, config),
    db.GameSession.findAll({
      where: { userId, status: 'completed', gameType: 'pronunciation-drill', score: { [Op.ne]: null } },
      attributes: ['score'],
      order: [['completedAt', 'DESC'], ['id', 'DESC']],
      limit: config.weakPronunciationWindow,
      raw: true,
    }),
    db.sequelize.query(
      `SELECT q.id AS questId, q.title, q.goal, q.resetType, p.progress, p.completed, p.lastResetAt
         FROM Quest q
         LEFT JOIN UserQuestProgress p ON p.questId = q.id AND p.userId = ?
        WHERE q.isActive = 1 AND q.type = 'individual'`,
      { replacements: [userId], type: QueryTypes.SELECT }
    ),
    badgeIds.length
      ? db.Badge.findAll({ where: { id: badgeIds }, attributes: ['id', 'criteriaType'], raw: true })
      : Promise.resolve([]),
    db.RecommendationDismissal.findAll({
      where: { userId, dismissedUntil: { [Op.gt]: at } },
      attributes: ['recKey'],
      raw: true,
    }),
    findTopMatchName(userId, friendsCount, at),
  ]);

  const criteria = new Map(badges.map((b) => [b.id, b.criteriaType]));
  return {
    meetings: sections.upcoming?.meetings ?? [],
    streak: sections.streak ?? { days: 0, practicedToday: false },
    friendsCount,
    topMatchName,
    onlineFriends: onlineFriends.map(({ id, firstName }) => ({ id, firstName })),
    today: todayRow ?? { gamesCompleted: 0, tutorSessions: 0, journalEntries: 0 },
    nextBadges: nextBadges.map((b) => ({ ...b, criteriaType: criteria.get(b.badgeId) ?? '' })),
    recentDrillScores: drills.map((d) => d.score),
    quests: openQuests(questRows, at),
    dismissedKeys: dismissals.map((d) => d.recKey),
  };
}

/**
 * `recommendations` block of the dashboard summary. `sections` are the finished
 * { profile, learning, streak, social, milestones, upcoming } from getSummary (D6KELE-19).
 */
export async function getRecommendations(userId, sections = {}, { at = new Date(), config = DASHBOARD } = {}) {
  const facts = await loadFacts(userId, sections, { at, config });
  return buildRecommendations(facts, config, at);
}

/**
 * Hides `key` for this user until now + dismissHours (a repeat dismissal moves it forward),
 * and deletes this user's expired dismissals so the table doesn't grow.
 * Returns the stored dismissedUntil, or null when the key is invalid.
 */
export async function dismissRecommendation(userId, key, { at = new Date(), config = DASHBOARD } = {}) {
  const recKey = validateKey(key);
  if (!recKey) return null;
  const until = new Date(at.getTime() + config.dismissHours * HOUR_MS);
  // One atomic INSERT … ON DUPLICATE KEY UPDATE, with dates bound in UTC (see findOnlineFriends).
  await db.sequelize.query(
    `INSERT INTO RecommendationDismissal (userId, recKey, dismissedUntil, createdAt, updatedAt)
     VALUES ($userId, $recKey, $until, $at, $at)
     ON DUPLICATE KEY UPDATE dismissedUntil = $until, updatedAt = $at`,
    { bind: { userId, recKey, until, at } }
  );
  await db.sequelize.query(
    'DELETE FROM RecommendationDismissal WHERE userId = $userId AND dismissedUntil <= $at',
    { bind: { userId, at } }
  );
  return until;
}
