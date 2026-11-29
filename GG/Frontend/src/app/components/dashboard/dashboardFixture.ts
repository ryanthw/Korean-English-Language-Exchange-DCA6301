import type { DashboardRange, DashboardSummary, PublicUser, Recommendation, Trends } from './types';

// Sample dashboard data for building widgets before the real summary is wired (D6KELE-24).
// The data is synthetic. Dates are relative to when the module loads, in the browser's time zone,
// so trends end today and meetings fall in the next 7 days (task 006, plan D2).

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Local `YYYY-MM-DD` for `daysFromToday` days after `now` (negative = past). */
export function localDateString(daysFromToday: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** ISO-8601 in the browser's time zone with its offset, e.g. `2026-10-23T19:00:00-04:00`, like the backend. */
export function toLocalIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Local ISO timestamp `offsetMs` from `now`. */
function isoFromNow(offsetMs: number, now: Date): string {
  return toLocalIso(new Date(now.getTime() + offsetMs));
}

/** Local ISO timestamp at local `hour`:00, `daysFromToday` days after `now`. */
function isoAtLocalHour(daysFromToday: number, hour: number, now: Date): string {
  return toLocalIso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday, hour));
}

/** `count` daily points ending today, oldest first. `values(i)` gives point i's numbers. */
export function dailyPoints(
  count: number,
  values: (index: number) => { xpEarned: number; activities: number },
  now: Date = new Date(),
): DashboardSummary['trends']['points'] {
  return Array.from({ length: count }, (_, i) => ({
    date: localDateString(i - (count - 1), now),
    ...values(i),
  }));
}

/** `count` weekly points ending this week, oldest first. `date` is each week's Monday, like the backend. */
export function weeklyPoints(
  count: number,
  values: (index: number) => { xpEarned: number; activities: number },
  now: Date = new Date(),
): DashboardSummary['trends']['points'] {
  const thisMonday = -((now.getDay() + 6) % 7);
  return Array.from({ length: count }, (_, i) => ({
    date: localDateString(thisMonday - 7 * (count - 1 - i), now),
    ...values(i),
  }));
}

const now = new Date();
// The first meeting starts on the next whole hour at least 5 h away (inside the 24 h "meeting soon" window).
const meetingSoonStart = new Date(Math.ceil((now.getTime() + 5 * HOUR_MS) / HOUR_MS) * HOUR_MS);
const meetingSoonHours = Math.ceil((meetingSoonStart.getTime() - now.getTime()) / HOUR_MS);

const minji: PublicUser = { id: 31, firstName: 'Minji', photo: null };
const jaehyun: PublicUser = { id: 32, firstName: 'Jaehyun', photo: null };
const soyeon: PublicUser = { id: 33, firstName: 'Soyeon', photo: null };
const taeyang: PublicUser = { id: 34, firstName: 'Taeyang', photo: null };
const haneul: PublicUser = { id: 35, firstName: 'Haneul', photo: null };

// Some quiet days and some busy ones, then the last 5 days (the 5-day streak) all practiced.
const XP_PATTERN = [0, 60, 120, 0, 40, 180, 90, 0, 0, 150];
const STREAK_XP = [40, 120, 60, 90, 80];

function dailyFixtureValues(count: number): (i: number) => { xpEarned: number; activities: number } {
  // The last 5 days are the streak, whatever the series length.
  return (i) => {
    const xpEarned = i >= count - 5 ? STREAK_XP[i - (count - 5)] : XP_PATTERN[i % XP_PATTERN.length];
    return { xpEarned, activities: xpEarned === 0 ? 0 : Math.ceil(xpEarned / 60) };
  };
}

// Weekly totals for "all time": a slow start, a two-week break, then steadier practice.
const WEEKLY_XP = [60, 0, 120, 180, 240, 0, 0, 300, 220, 360, 420, 280, 510, 390, 460, 600, 330, 540, 480, 390];

/** Trends for each range (task 011, plan D4), so the dev range toggle has data to switch between. */
export const trendsFixtures: Record<DashboardRange, Trends> = {
  '7d': { range: '7d', bucket: 'day', points: dailyPoints(7, dailyFixtureValues(7), now) },
  '30d': { range: '30d', bucket: 'day', points: dailyPoints(30, dailyFixtureValues(30), now) },
  all: {
    range: 'all',
    bucket: 'week',
    points: weeklyPoints(WEEKLY_XP.length, (i) => ({
      xpEarned: WEEKLY_XP[i],
      activities: Math.ceil(WEEKLY_XP[i] / 60),
    }), now),
  },
};

/** A level 3 learner with every section filled. */
export const dashboardFixture: DashboardSummary = {
  profile: {
    firstName: 'Alex',
    photo: null,
    nativeLanguage: 'English',
    targetLanguage: 'Korean',
    proficiency: 'Intermediate',
    profileComplete: true,
  },
  learning: {
    wordsLearned: 86,
    gamesPlayed: 42,
    xp: 240, // useraccount.xp is the XP inside the current level, so it equals xpIntoLevel
    level: 3,
    xpIntoLevel: 240,
    xpPerLevel: 1500, // level × 500 (api.md)
    avgPronunciationScore: 78,
  },
  social: {
    friends: 3,
    messagesThisWeek: 27,
    callsAndMeetingsThisWeek: 2,
    mostActivePartner: minji,
  },
  streak: { days: 5, practicedToday: true },
  trends: trendsFixtures['30d'],
  milestones: {
    recent: [
      { badgeId: 3, name: 'Game Enthusiast', icon: '🕹️', tier: 'silver', earnedAt: isoFromNow(-2 * DAY_MS, now) },
      { badgeId: 19, name: 'Social Butterfly', icon: '🦋', tier: 'bronze', earnedAt: isoFromNow(-9 * DAY_MS, now) },
    ],
    next: [
      { badgeId: 7, name: 'Vocab Builder', icon: '📚', tier: 'silver', progress: 8, goal: 10 },
      { badgeId: 4, name: 'Game Master', icon: '🏆', tier: 'gold', progress: 42, goal: 100 },
    ],
  },
  upcoming: {
    meetings: [
      {
        id: 501,
        partner: minji,
        startsAt: toLocalIso(meetingSoonStart),
        endsAt: toLocalIso(new Date(meetingSoonStart.getTime() + HOUR_MS)),
        topic: 'Ordering food at a café',
      },
      {
        id: 502,
        partner: jaehyun,
        startsAt: isoAtLocalHour(3, 19, now),
        endsAt: isoAtLocalHour(3, 20, now),
        topic: null,
      },
    ],
    pending: {
      friendRequests: 1,
      challenges: 1,
      teamInvites: 1,
      callInvites: 1,
      items: [
        { type: 'friendRequest', id: 701, from: taeyang, detail: null, createdAt: isoFromNow(-1 * HOUR_MS, now) },
        { type: 'challenge', id: 702, from: soyeon, detail: 'term-matching', createdAt: isoFromNow(-5 * HOUR_MS, now) },
        { type: 'teamInvite', id: 703, from: haneul, detail: 'Seoul Speakers', createdAt: isoFromNow(-1 * DAY_MS, now) },
      ],
    },
  },
  // One card per rule, highest priority first (features/home-dashboard.md → recommendation keys).
  recommendations: [
    { key: 'meeting:501', priority: 1, reasonKey: 'meetingSoon', params: { name: 'Minji', hours: meetingSoonHours }, action: { route: '/schedule' } },
    { key: 'say-hi:32', priority: 3, reasonKey: 'sayHi', params: { name: 'Jaehyun' }, action: { route: '/chat/32' } },
    {
      key: 'badge:7',
      priority: 6,
      reasonKey: 'badgeClose',
      params: { badge: 'Vocab Builder', remaining: 2, criteriaType: 'term_matching_played' },
      action: { route: '/games' },
    },
    {
      key: 'quest:4',
      priority: 8,
      reasonKey: 'questActive',
      params: { quest: 'Daily Practice', progress: 1, goal: 3 },
      action: { route: '/games' },
    },
  ],
  activity: [
    { id: 908, type: 'meeting', actor: jaehyun, preview: 'Small talk', entityType: 'meeting', entityId: 501, isRead: false, createdAt: isoFromNow(-5 * 60 * 1000, now) },
    { id: 907, type: 'quest_completed', actor: null, preview: 'Daily Practice', entityType: 'quest', entityId: 4, isRead: false, createdAt: isoFromNow(-10 * 60 * 1000, now) },
    { id: 906, type: 'message', actor: minji, preview: '내일 통화 기대돼요! See you tomorrow 😊', entityType: 'message', entityId: 8812, isRead: false, createdAt: isoFromNow(-20 * 60 * 1000, now) },
    { id: 905, type: 'friend_request', actor: taeyang, preview: '', entityType: 'friendRequest', entityId: 701, isRead: false, createdAt: isoFromNow(-1 * HOUR_MS, now) },
    { id: 904, type: 'challenge', actor: soyeon, preview: 'term-matching', entityType: 'challenge', entityId: 702, isRead: false, createdAt: isoFromNow(-5 * HOUR_MS, now) },
    { id: 903, type: 'team_invite', actor: haneul, preview: 'Seoul Speakers', entityType: 'teamInvite', entityId: 703, isRead: true, createdAt: isoFromNow(-1 * DAY_MS, now) },
    { id: 902, type: 'badge_earned', actor: null, preview: 'Game Enthusiast', entityType: 'badge', entityId: 3, isRead: true, createdAt: isoFromNow(-2 * DAY_MS, now) },
    { id: 901, type: 'postcard', actor: jaehyun, preview: 'Greetings from Busan!', entityType: 'postcard', entityId: 120, isRead: true, createdAt: isoFromNow(-3 * DAY_MS, now) },
  ],
};

/**
 * Dev-only: one card of every reasonKey plus the awkward cases (task 018, plan D4). It has more than the
 * contract's 5 cards on purpose; the main fixture stays within 0–5.
 */
export const allRecommendationsFixture: Recommendation[] = [
  { key: 'meeting:501', priority: 1, reasonKey: 'meetingSoon', params: { name: 'Minji', hours: 1 }, action: { route: '/schedule' } },
  { key: 'streak', priority: 2, reasonKey: 'streakAtRisk', params: { days: 4 }, action: { route: '/games' } },
  { key: 'say-hi:32', priority: 3, reasonKey: 'sayHi', params: { name: 'Jaehyun' }, action: { route: '/chat/32' } },
  { key: 'tutor', priority: 4, reasonKey: 'tryTutor', params: {}, action: { route: '/tutor' } },
  { key: 'find-partner', priority: 5, reasonKey: 'findPartner', params: {}, action: { route: '/discover' } },
  { key: 'badge:7', priority: 6, reasonKey: 'badgeClose', params: { badge: 'Vocab Builder', remaining: 1, criteriaType: 'term_matching_played' }, action: { route: '/games' } },
  { key: 'badge:9', priority: 6, reasonKey: 'badgeClose', params: { badge: 'Mystery Badge', remaining: 3, criteriaType: '' }, action: { route: '/games' } },
  { key: 'weak-pronunciation', priority: 7, reasonKey: 'weakPronunciation', params: { score: 62 }, action: { route: '/games' } },
  { key: 'quest:4', priority: 8, reasonKey: 'questActive', params: { quest: 'Daily Practice', progress: 0, goal: 3 }, action: { route: '/games' } },
  { key: 'journal-today', priority: 8, reasonKey: 'journalToday', params: {}, action: { route: '/journal' } },
  { key: 'play-today', priority: 9, reasonKey: 'playGameToday', params: {}, action: { route: '/games' } },
  { key: 'future:1', priority: 9, reasonKey: 'somethingNew' as Recommendation['reasonKey'], params: {}, action: { route: '/home' } },
];

/** A brand-new user: the contract's empty shapes. */
export const emptyDashboardFixture: DashboardSummary = {
  profile: { firstName: 'Alex', photo: null, nativeLanguage: null, targetLanguage: null, proficiency: null, profileComplete: false },
  learning: { wordsLearned: 0, gamesPlayed: 0, xp: 0, level: 1, xpIntoLevel: 0, xpPerLevel: 500, avgPronunciationScore: null },
  social: { friends: 0, messagesThisWeek: 0, callsAndMeetingsThisWeek: 0, mostActivePartner: null },
  streak: { days: 0, practicedToday: false },
  trends: { range: '30d', bucket: 'day', points: dailyPoints(30, () => ({ xpEarned: 0, activities: 0 }), now) },
  milestones: { recent: [], next: [] },
  upcoming: { meetings: [], pending: { friendRequests: 0, challenges: 0, teamInvites: 0, callInvites: 0, items: [] } },
  recommendations: [],
  activity: [],
};
