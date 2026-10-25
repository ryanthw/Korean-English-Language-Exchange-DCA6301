// Dashboard "For you" recommendations (task 005; home-dashboard.md → Recommendation rules
// and Integration contract). Rules run on every dashboard load (no AI, no caching).
// The rules are pure (buildRecommendations); the DB layer only gathers the facts they need.

const HOUR_MS = 60 * 60 * 1000;
export const MAX_CARDS = 5;
export const MIN_CARDS = 3;
export const MAX_KEY_LENGTH = 100;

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

// No `name`: matchingService.checkFriends is one query per candidate and returns full names (task 005 plan).
const findPartnerCard = () => card('find-partner', 5, 'findPartner', {}, '/discover');

/**
 * The 9 rules in priority order. Each returns its candidate cards, best first;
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
  (f) => (!(f.friendsCount > 0) ? [findPartnerCard()] : []),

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
    () => (has('findPartner') ? null : firstOpen([findPartnerCard()])),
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

/** The dismiss key from the URL: trimmed, 1–100 characters. Returns null when invalid. */
export function validateKey(key) {
  if (typeof key !== 'string') return null;
  const trimmed = key.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_KEY_LENGTH ? trimmed : null;
}
