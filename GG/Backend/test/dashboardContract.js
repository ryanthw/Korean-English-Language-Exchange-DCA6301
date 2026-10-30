// The DashboardSummary contract (features/home-dashboard.md → Integration contract → Response
// types) as a recursive checker, shared by the dashboard summary tests (task 009, AC1/AC3).
// Not a test file itself: `npm test` only runs `*.test.js`.
import assert from 'node:assert/strict';

const isString = (v) => typeof v === 'string';
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);
const isBool = (v) => typeof v === 'boolean';
const isStringOrNull = (v) => v === null || isString(v);
const isNumberOrNull = (v) => v === null || isNumber(v);
const isDate = (v) => isString(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTimestamp = (v) => isString(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}:\d{2}|Z)$/.test(v);

// Keys that must never appear anywhere in the response (security.md → public profile fields).
export const FORBIDDEN_KEYS = ['email', 'password', 'age', 'lastName', 'gender', 'profession', 'mbti', 'zodiac', 'bio'];

/** Asserts `obj` has exactly `spec`'s keys and each value passes its check. */
function exact(obj, spec, path) {
  assert.ok(obj && typeof obj === 'object' && !Array.isArray(obj), `${path} should be an object`);
  assert.deepEqual(Object.keys(obj).sort(), Object.keys(spec).sort(), `${path} keys`);
  for (const [key, check] of Object.entries(spec)) {
    if (typeof check === 'function') assert.ok(check(obj[key], `${path}.${key}`), `${path}.${key} = ${JSON.stringify(obj[key])}`);
    else exact(obj[key], check, `${path}.${key}`);
  }
  return true;
}

const list = (itemCheck) => (v, path) => Array.isArray(v) && v.every((item, i) => itemCheck(item, `${path}[${i}]`));
const publicUser = (v, path) => exact(v, { id: isNumber, firstName: isString, photo: isStringOrNull }, path);
const publicUserOrNull = (v, path) => v === null || publicUser(v, path);

const SPEC = {
  profile: {
    firstName: isString, photo: isStringOrNull, nativeLanguage: isStringOrNull,
    targetLanguage: isStringOrNull, proficiency: isStringOrNull, profileComplete: isBool,
  },
  learning: {
    wordsLearned: isNumber, gamesPlayed: isNumber, xp: isNumber, level: isNumber,
    xpIntoLevel: isNumber, xpPerLevel: isNumber, avgPronunciationScore: isNumberOrNull,
  },
  social: {
    friends: isNumber, messagesThisWeek: isNumber, callsAndMeetingsThisWeek: isNumber,
    mostActivePartner: publicUserOrNull,
  },
  streak: { days: isNumber, practicedToday: isBool },
  trends: {
    range: (v) => ['7d', '30d', 'all'].includes(v),
    bucket: (v) => ['day', 'week'].includes(v),
    points: list((p, path) => exact(p, { date: isDate, xpEarned: isNumber, activities: isNumber }, path)),
  },
  milestones: {
    recent: list((b, path) => exact(b, { badgeId: isNumber, name: isString, icon: isStringOrNull, tier: isString, earnedAt: isTimestamp }, path)),
    next: list((b, path) => exact(b, { badgeId: isNumber, name: isString, icon: isStringOrNull, tier: isString, progress: isNumber, goal: isNumber }, path)),
  },
  upcoming: {
    meetings: list((m, path) => exact(m, { id: isNumber, partner: publicUser, startsAt: isTimestamp, endsAt: isTimestamp, topic: isStringOrNull }, path)),
    pending: {
      friendRequests: isNumber, challenges: isNumber, teamInvites: isNumber, callInvites: isNumber,
      items: list((p, path) => exact(p, {
        type: (v) => ['friendRequest', 'challenge', 'teamInvite'].includes(v),
        id: isNumber, from: publicUser, detail: isStringOrNull, createdAt: isTimestamp,
      }, path)),
    },
  },
  recommendations: list((r, path) => exact(r, {
    key: isString,
    priority: isNumber,
    reasonKey: isString,
    params: (p) => p && typeof p === 'object' && Object.values(p).every((v) => isString(v) || isNumber(v)),
    action: { route: isString },
  }, path)),
  activity: list((a, path) => exact(a, {
    id: isNumber, type: isString, actor: publicUserOrNull, preview: isString,
    entityType: isString, entityId: isNumberOrNull, isRead: isBool, createdAt: isTimestamp,
  }, path)),
};

/** Asserts `summary` is exactly a DashboardSummary: every key, every type, nothing extra. */
export function assertSummaryShape(summary) {
  exact(summary, SPEC, 'summary');
  const found = [];
  (function scan(v, path) {
    if (Array.isArray(v)) v.forEach((item, i) => scan(item, `${path}[${i}]`));
    else if (v && typeof v === 'object') {
      for (const [k, child] of Object.entries(v)) {
        if (FORBIDDEN_KEYS.includes(k)) found.push(`${path}.${k}`);
        scan(child, `${path}.${k}`);
      }
    }
  })(summary, 'summary');
  assert.deepEqual(found, [], 'private fields in the response');
}

/** The contract's empty shapes (features/home-dashboard.md → Empty shapes), minus trends and recommendations. */
export const EMPTY_SHAPES = {
  learning: { wordsLearned: 0, gamesPlayed: 0, xp: 0, level: 1, xpIntoLevel: 0, xpPerLevel: 500, avgPronunciationScore: null },
  social: { friends: 0, messagesThisWeek: 0, callsAndMeetingsThisWeek: 0, mostActivePartner: null },
  streak: { days: 0, practicedToday: false },
  milestones: { recent: [], next: [] },
  upcoming: { meetings: [], pending: { friendRequests: 0, challenges: 0, teamInvites: 0, callInvites: 0, items: [] } },
  activity: [],
};
