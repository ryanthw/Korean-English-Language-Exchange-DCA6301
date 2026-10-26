import db from '../models/index.js';
import { localDateFor } from './localDate.js';
import { buildTrendPoints, getLearningProgress, getTrends, normalizeRange, shapeLearning } from './progressService.js';
import { emptyUpcoming, getUpcoming } from './upcomingService.js';
import { getRecommendations } from './recommendationService.js';

// ── Home Dashboard summary (task 009, D6KELE-19; home-dashboard.md → Integration contract) ──

const text = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/**
 * `profile` from a useraccount row and a UserProfile row (either may be null). Only the
 * contract's fields. profileComplete is false without a UserProfile row or a target_language.
 */
export function shapeProfileSummary(account, profile) {
  const targetLanguage = text(profile?.target_language);
  return {
    firstName: text(account?.firstName) ?? '',
    photo: text(account?.profileImage),
    nativeLanguage: text(profile?.native_language),
    targetLanguage,
    proficiency: text(profile?.target_language_proficiency),
    profileComplete: Boolean(profile) && targetLanguage !== null,
  };
}

/** `profile` block of the dashboard summary. 2 primary-key lookups, run in parallel. */
export async function getProfileSummary(userId) {
  const [account, profile] = await Promise.all([
    db.UserAccount.findByPk(userId, { attributes: ['firstName', 'profileImage'], raw: true }),
    db.UserProfile.findByPk(userId, {
      attributes: ['native_language', 'target_language', 'target_language_proficiency'],
      raw: true,
    }),
  ]);
  return shapeProfileSummary(account, profile);
}

/**
 * Each section's empty shape (contract → Empty shapes), as functions so every caller gets a
 * fresh object. `trends` needs the range and today's date: 30 zero points ending today for 30d.
 */
export const EMPTY_SECTIONS = Object.freeze({
  profile: () => shapeProfileSummary(null, null),
  learning: () => shapeLearning(null),
  social: () => ({ friends: 0, messagesThisWeek: 0, callsAndMeetingsThisWeek: 0, mostActivePartner: null }),
  streak: () => ({ days: 0, practicedToday: false }),
  trends: (range, today) => buildTrendPoints([], range, today),
  milestones: () => ({ recent: [], next: [] }),
  upcoming: () => emptyUpcoming(),
  recommendations: () => [],
  activity: () => [],
});

/**
 * The section functions getSummary calls. `null` = not built yet, so the section returns its
 * empty shape; each section's ticket replaces its `null` with the real call (contract → Stubs).
 * Tests pass their own loaders (plan D6).
 */
export const SECTION_LOADERS = Object.freeze({
  profile: (userId) => getProfileSummary(userId),
  learning: (userId) => getLearningProgress(userId),
  social: null, // D6KELE-44 → socialStatsService.getSocialStats
  streak: null, // D6KELE-21 → streakService.getStreak
  trends: (userId, { range, at }) => getTrends(userId, range, { at }),
  milestones: null, // D6KELE-44 → milestoneService.getDashboardMilestones
  upcoming: (userId, { at }) => getUpcoming(userId, { at }),
  activity: null, // D6KELE-49 → activityFeedService.getActivityFeed
  recommendations: (userId, sections, { at }) => getRecommendations(userId, sections, { at }),
});

// Everything except recommendations, which needs the finished sections.
const INDEPENDENT_SECTIONS = ['profile', 'learning', 'social', 'streak', 'trends', 'milestones', 'upcoming', 'activity'];

/** Runs one section; a stub, a throw or a missing value gives `undefined` (→ its empty shape). */
async function loadSection(name, load) {
  if (!load) return undefined;
  try {
    return (await load()) ?? undefined;
  } catch (err) {
    console.error(`[dashboard] ${name} failed:`, err?.message || err);
    return undefined;
  }
}

/**
 * `GET /api/dashboard/summary` for the session user. Runs the independent sections in
 * parallel, then recommendations with the finished sections and the same `at`. A section
 * that fails is logged and replaced by its empty shape, so the dashboard still loads.
 */
export async function getSummary(userId, { range, at = new Date(), loaders = SECTION_LOADERS } = {}) {
  const r = normalizeRange(range);
  const options = { range: r, at };

  const loaded = await Promise.all(
    INDEPENDENT_SECTIONS.map((name) => loadSection(name, loaders[name] && (() => loaders[name](userId, options))))
  );
  const s = Object.fromEntries(INDEPENDENT_SECTIONS.map((name, i) => [name, loaded[i]]));
  for (const name of INDEPENDENT_SECTIONS) {
    if (s[name] === undefined) {
      // The trends fallback can't see the user's time zone (that lookup may be what failed), so it uses UTC.
      s[name] = name === 'trends' ? EMPTY_SECTIONS.trends(r, localDateFor(at, 'UTC')) : EMPTY_SECTIONS[name]();
    }
  }

  const { profile, learning, streak, social, milestones, upcoming } = s;
  const recommendations = (await loadSection('recommendations', loaders.recommendations
    && (() => loaders.recommendations(userId, { profile, learning, streak, social, milestones, upcoming }, { at }))))
    ?? EMPTY_SECTIONS.recommendations();

  // Key order follows the contract's DashboardSummary.
  return {
    profile,
    learning,
    social,
    streak,
    trends: s.trends,
    milestones,
    upcoming,
    recommendations,
    activity: s.activity,
  };
}

// ── v5 (kept for the legacy POST /Dashboard in web.js) ──

let handleUserDashBoard = (id) => {
    return new Promise(async (resolve, reject) => {
        try {
            let userData = {};

            // Fetch user data from UserAccount
            let userAccount = await db.UserAccount.findOne({
                where: { id: id },
                attributes: ['firstName', 'lastName', 'email']
            });

            // Fetch user profile data (age, gender, profession, mbti, zodiac, default_time_zone) from UserProfile
            let userProfile = await db.UserProfile.findOne({
                where: { id: id },
                attributes: ['age', 'gender', 'profession', 'mbti', 'zodiac', 'default_time_zone']
            });

            if (userAccount) {
                userData.user = {
                    firstName: userAccount.firstName,
                    lastName: userAccount.lastName,
                    email: userAccount.email,
                    age: userProfile ? userProfile.age : null,
                    gender: userProfile ? userProfile.gender : null,
                    profession: userProfile ? userProfile.profession : null,
                    mbti: userProfile ? userProfile.mbti : null,
                    zodiac: userProfile ? userProfile.zodiac : null,
                    default_time_zone: userProfile ? userProfile.default_time_zone : 'UTC'
                };
                userData.errCode = 0;
                userData.errMessage = 'OK';
            } else {
                userData.errCode = 2;
                userData.errMessage = 'User not found!';
            }
            resolve(userData);
        } catch (e) {
            reject(e);
        }
    });
};

const dashboardService = { handleUserDashBoard };
export default dashboardService;