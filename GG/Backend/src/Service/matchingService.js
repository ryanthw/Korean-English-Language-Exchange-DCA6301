// Matchmaking Service (task 028, D6KELE-30; docs/features/matching.md). One scoring for
// Discover, the AI Assistant's partnerMatching tool and the dashboard's find-partner card.
// The weights come from config/profile-matching.json → weights; the code only has fallbacks.
import db from '../models/index.js';
import { pool } from '../config/connectDB.js';
import { withoutPrivateFields } from './profilePrivacy.js';
import { getProfileCustomizationOptions } from './profileValidation.js';
import { normalizeTimeZone, localDateFor, addDays } from './localDate.js';
import { localToInstant, parseDay, parseTime } from './meetingSchedule.js';

/** Fallbacks for config/profile-matching.json → weights (the matching.md starting values). */
export const DEFAULT_WEIGHTS = Object.freeze({
  languageSwap: 50,
  languageOneWay: 25,
  learningGoal: 40,
  communicationStyle: 40,
  commitmentMax: 25,
  commitmentStepPenalty: 5,
  interestEach: 5,
  interestCap: 25,
  mbti: 15,
  zodiac: 15,
  availabilityMax: 25,
  availabilityMinHours: 1,
  availabilityCapHours: 5,
  genderPreference: 10,
});

const MUST_BE_POSITIVE = new Set(['interestCap', 'availabilityCapHours']);

/**
 * The `weights` block, checked key by key: each must be a finite number ≥ 0 (`interestCap` and
 * `availabilityCapHours` > 0, and the cap above `availabilityMinHours`). A missing or invalid
 * key falls back to its default, with one warning per key through `warn`.
 */
export function readMatchingWeights(block, { warn = console.warn } = {}) {
  const source = block !== null && typeof block === 'object' ? block : {};
  const weights = {};
  for (const [key, fallback] of Object.entries(DEFAULT_WEIGHTS)) {
    const raw = source[key];
    const ok =
      typeof raw === 'number' && Number.isFinite(raw) && (MUST_BE_POSITIVE.has(key) ? raw > 0 : raw >= 0);
    if (!ok) warn(`[matching] weights.${key} is missing or invalid (${JSON.stringify(raw)}); using ${fallback}`);
    weights[key] = ok ? raw : fallback;
  }
  if (weights.availabilityCapHours <= weights.availabilityMinHours) {
    warn(
      `[matching] weights.availabilityCapHours (${weights.availabilityCapHours}) must be above availabilityMinHours ` +
        `(${weights.availabilityMinHours}); using ${DEFAULT_WEIGHTS.availabilityMinHours}–${DEFAULT_WEIGHTS.availabilityCapHours}`
    );
    weights.availabilityMinHours = DEFAULT_WEIGHTS.availabilityMinHours;
    weights.availabilityCapHours = DEFAULT_WEIGHTS.availabilityCapHours;
  }
  return Object.freeze(weights);
}

/** The live weights, read once at startup. */
export const MATCHING_WEIGHTS = readMatchingWeights(getProfileCustomizationOptions().weights);

// ── Weekly availability overlap ──────────────────────────────────────────────────────────
// A UserAvailability slot is a day name plus wall-clock times in the owner's
// UserProfile.default_time_zone (as meetingSchedule.js and the Schedule page read it). Each
// slot becomes an interval on a UTC weekly clock (ms modulo one week), using the offsets of
// the week around `at`, so the overlap follows DST.

const HOUR_MS = 60 * 60 * 1000;
const DAY_SECONDS = 24 * 60 * 60;
const WEEK_MS = 7 * 24 * HOUR_MS;

/** Seconds after midnight; '24:00' (a valid MySQL TIME) is midnight at the end of the day. */
function parseSlotTime(value) {
  if (typeof value === 'string' && /^24:00(:00)?$/.test(value.trim())) return DAY_SECONDS;
  return parseTime(value);
}

/**
 * The slots as [start, end) ms on the UTC weekly clock, merged so overlaps count once.
 * `cache` (a Map) reuses zone conversions across calls: they're the slow part (Intl), and
 * availability slots repeat a lot (the Schedule grid uses whole hours).
 */
export function weeklyIntervals(slots, timeZone, at = new Date(), cache = new Map()) {
  const zone = normalizeTimeZone(timeZone);
  // Weekday index → its local date within today − 3 … today + 3 (any seven consecutive days work).
  const daysKey = `${zone}|days|${at.getTime()}`;
  let dateOfWeekday = cache.get(daysKey);
  if (!dateOfWeekday) {
    const today = localDateFor(at, zone);
    dateOfWeekday = new Array(7);
    for (let offset = -3; offset <= 3; offset += 1) {
      const date = addDays(today, offset);
      dateOfWeekday[new Date(`${date}T00:00:00Z`).getUTCDay()] = date;
    }
    cache.set(daysKey, dateOfWeekday);
  }
  const instantMs = (date, seconds) => {
    const key = `${zone}|${date}|${seconds}`;
    let ms = cache.get(key);
    if (ms === undefined) {
      ms = localToInstant(date, seconds, zone).getTime();
      cache.set(key, ms);
    }
    return ms;
  };
  const raw = [];
  for (const slot of Array.isArray(slots) ? slots : []) {
    const day = parseDay(slot?.day_of_week);
    const start = parseSlotTime(slot?.start_time);
    const end = parseSlotTime(slot?.end_time);
    if (day === null || start === null || end === null || start === end || start >= DAY_SECONDS) continue;
    const date = dateOfWeekday[day];
    // end ≤ start runs past midnight; '24:00' ends at the next midnight.
    const startMs = instantMs(date, start);
    const endDate = end > start && end < DAY_SECONDS ? date : addDays(date, 1);
    const endMs = instantMs(endDate, end % DAY_SECONDS);
    const length = endMs - startMs;
    if (length <= 0) continue;
    const from = ((startMs % WEEK_MS) + WEEK_MS) % WEEK_MS;
    if (from + length <= WEEK_MS) {
      raw.push([from, from + length]);
    } else {
      raw.push([from, WEEK_MS], [0, from + length - WEEK_MS]);
    }
  }
  raw.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of raw) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
}

/** Hours per week that two sets of merged weekly intervals have in common. */
export function overlapHours(intervalsA, intervalsB) {
  let i = 0;
  let j = 0;
  let total = 0;
  while (i < intervalsA.length && j < intervalsB.length) {
    const [aStart, aEnd] = intervalsA[i];
    const [bStart, bEnd] = intervalsB[j];
    total += Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
    if (aEnd < bEnd) i += 1;
    else j += 1;
  }
  return total / HOUR_MS;
}

/** Weekly overlap in hours of two users' availability, each read in its own time zone. */
export function weeklyOverlapHours(slotsA, zoneA, slotsB, zoneB, at = new Date()) {
  return overlapHours(weeklyIntervals(slotsA, zoneA, at), weeklyIntervals(slotsB, zoneB, at));
}

// ── Scoring ───────────────────────────────────────────────────────────────────────────────

const text = (value) => (value === null || value === undefined ? '' : String(value).trim());

/** Both set and equal after trimming; `caseInsensitive` as the v5 Discover SQL compared them. */
function same(a, b, caseInsensitive = false) {
  const x = text(a);
  const y = text(b);
  if (!x || !y) return false;
  return caseInsensitive ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/**
 * The pair's language fit, from the languages alone (not the weights, so a weight of 0 doesn't
 * change it): 'swap' when they speak what the viewer learns and learn what the viewer speaks,
 * 'oneWay' when one side of that holds, else null. scorePair and the assistant's filter both use
 * it (task 042).
 */
export function languageFit(viewer, candidate) {
  const theyTeachMe = same(candidate.native_language, viewer.target_language, true);
  const iTeachThem = same(candidate.target_language, viewer.native_language, true);
  if (theyTeachMe && iTeachThem) return 'swap';
  return theyTeachMe || iTeachThem ? 'oneWay' : null;
}

/**
 * The partners the viewer can actually exchange languages with, as [swaps, oneWay], each in the
 * given order; candidates with no fit are dropped (task 042, PR #34 review). Goal and style
 * together outscore a swap, so callers that suggest one partner or a short list (the assistant,
 * the dashboard's find-partner card) use this rather than the score order alone. Scores are
 * unchanged.
 */
export function languageFitGroups(viewer, matches) {
  const swaps = [];
  const oneWay = [];
  for (const match of matches) {
    const fit = languageFit(viewer, match);
    if (fit === 'swap') swaps.push(match);
    else if (fit === 'oneWay') oneWay.push(match);
  }
  return [swaps, oneWay];
}

const toNumber = (value) => (value === null || value === undefined || value === '' ? null : Number(value));

/**
 * Score `candidate` for `viewer` (task 028, matching.md). Both are plain objects:
 * { native_language, target_language, learning_goal, communication_style, commitment_level,
 *   mbti, zodiac, gender, preferred_partner_gender (viewer), default_time_zone,
 *   interestIds: Set|Array, availability: [{ day_of_week, start_time, end_time }] }.
 * `week` (weeklyIntervals of the availability), when present, is used instead of recomputing it.
 *
 * Every factor is always applied except availability (only when both users have some) and
 * gender preference (only when the viewer has one). score = earned / max of the applied
 * factors × 100, rounded. reasons = [{ key, params? }], strongest first, never empty when the
 * candidate has a native language (the `speaks` fallback).
 */
export function scorePair(viewer, candidate, weights = MATCHING_WEIGHTS, { at = new Date() } = {}) {
  const factors = [];
  const add = (key, earned, max, reason = null) => factors.push({ key, earned, max, reason });

  // Language pair: a full swap, or one side of it.
  const fit = languageFit(viewer, candidate);
  const languageMax = Math.max(weights.languageSwap, weights.languageOneWay);
  if (fit === 'swap') {
    add('language', weights.languageSwap, languageMax, { key: 'languageSwap' });
  } else if (fit === 'oneWay') {
    add('language', weights.languageOneWay, languageMax, { key: 'languageOneWay' });
  } else {
    add('language', 0, languageMax);
  }

  const mine = new Set(viewer.interestIds ?? []);
  const shared = [...new Set(candidate.interestIds ?? [])].filter((id) => mine.has(id)).length;
  add(
    'interests',
    Math.min(weights.interestCap, weights.interestEach * shared),
    weights.interestCap,
    shared > 0 ? { key: 'sharedInterests', params: { count: shared } } : null
  );

  const goal = same(viewer.learning_goal, candidate.learning_goal);
  add('learningGoal', goal ? weights.learningGoal : 0, weights.learningGoal, goal ? { key: 'learningGoal' } : null);

  const style = same(viewer.communication_style, candidate.communication_style);
  add(
    'communicationStyle',
    style ? weights.communicationStyle : 0,
    weights.communicationStyle,
    style ? { key: 'communicationStyle' } : null
  );

  const mineCommitment = toNumber(viewer.commitment_level);
  const theirCommitment = toNumber(candidate.commitment_level);
  if (Number.isFinite(mineCommitment) && Number.isFinite(theirCommitment)) {
    const gap = Math.abs(mineCommitment - theirCommitment);
    add(
      'commitment',
      Math.max(0, weights.commitmentMax - weights.commitmentStepPenalty * gap),
      weights.commitmentMax,
      gap <= 1 ? { key: 'similarCommitment' } : null
    );
  } else {
    add('commitment', 0, weights.commitmentMax);
  }

  const weekOf = (person) => person.week ?? weeklyIntervals(person.availability, person.default_time_zone, at);
  const myWeek = weekOf(viewer);
  const theirWeek = weekOf(candidate);
  if (myWeek.length > 0 && theirWeek.length > 0) {
    const hours = overlapHours(myWeek, theirWeek);
    const counts = hours >= weights.availabilityMinHours;
    add(
      'availability',
      counts ? (weights.availabilityMax * Math.min(hours, weights.availabilityCapHours)) / weights.availabilityCapHours : 0,
      weights.availabilityMax,
      counts ? { key: 'availabilityOverlap', params: { hours: Math.max(1, Math.round(hours)) } } : null
    );
  }

  const mbti = same(viewer.mbti, candidate.mbti, true);
  add('mbti', mbti ? weights.mbti : 0, weights.mbti, mbti ? { key: 'sameMbti' } : null);

  const zodiac = same(viewer.zodiac, candidate.zodiac, true);
  add('zodiac', zodiac ? weights.zodiac : 0, weights.zodiac, zodiac ? { key: 'sameZodiac' } : null);

  if (text(viewer.preferred_partner_gender)) {
    const preferred = same(viewer.preferred_partner_gender, candidate.gender, true);
    add(
      'genderPreference',
      preferred ? weights.genderPreference : 0,
      weights.genderPreference,
      preferred ? { key: 'genderPreference' } : null
    );
  }

  const earned = factors.reduce((sum, f) => sum + f.earned, 0);
  const max = factors.reduce((sum, f) => sum + f.max, 0);
  // The epsilon keeps x.5 from rounding down through float error.
  const score = max > 0 ? Math.min(100, Math.max(0, Math.round((100 * earned) / max + 1e-9))) : 0;

  // Strongest first; ties keep the factor order above (Array.prototype.sort is stable).
  const reasons = factors
    .filter((f) => f.reason && f.earned > 0)
    .sort((a, b) => b.earned - a.earned)
    .map((f) => f.reason);
  const native = text(candidate.native_language);
  if (reasons.length === 0 && native) reasons.push({ key: 'speaks', params: { language: native } });

  return { score, reasons };
}

const byName = (a, b) =>
  text(a.firstName).localeCompare(text(b.firstName)) ||
  text(a.lastName).localeCompare(text(b.lastName)) ||
  Number(a.id) - Number(b.id);

/** A sorted copy: `best_match` = score, then name; `name` = first name, last name, id. */
export function rankMatches(matches, sort = 'best_match') {
  const list = [...matches];
  if (sort === 'name') return list.sort(byName);
  return list.sort((a, b) => b.score - a.score || byName(a, b));
}

// ── Candidates (DB) ───────────────────────────────────────────────────────────────────────

/** The viewer fields scorePair needs, plus what the callers check (profile completeness). */
const VIEWER_SQL = `
  SELECT id, native_language, target_language, target_language_proficiency, age, gender, profession,
         mbti, zodiac, default_time_zone, learning_goal, communication_style, commitment_level,
         preferred_partner_gender, visibility
    FROM UserProfile
   WHERE id = ?`;

/**
 * Who may be suggested to the viewer (matching.md → Target): `Show` profiles (NULL/'' count as
 * Show, as in v5) with a native language (nobody can exchange with a profile that has none, and
 * it guarantees the `speaks` fallback reason, task 042), not the viewer, no pending or accepted
 * FriendRequest, no legacy FriendsModel friendship, and not a removed pair still in its re-add
 * cooldown (blockedUntil, written with the DB clock, so compared with NOW()).
 */
const ELIGIBLE_SQL = `
      ua.id <> ?
  AND (up.visibility IS NULL OR up.visibility = '' OR up.visibility = 'Show')
  AND up.native_language REGEXP '[^[:space:]]'
  AND NOT EXISTS (
    SELECT 1 FROM FriendRequest fr
     WHERE fr.pairUser1Id = LEAST(ua.id, ?) AND fr.pairUser2Id = GREATEST(ua.id, ?)
       AND (fr.status IN ('pending', 'accepted') OR (fr.status = 'removed' AND fr.blockedUntil > NOW()))
  )
  AND NOT EXISTS (
    SELECT 1 FROM FriendsModel f
     WHERE ((f.user1_ID = ua.id AND f.user2_ID = ?) OR (f.user2_ID = ua.id AND f.user1_ID = ?))
       AND (f.status IS NULL OR f.status = 'accepted')
  )`;

/**
 * Discover's columns: v5's, minus `email` (never public, security.md; task 042). Nothing private:
 * no email, no preferred_partner_gender.
 */
const CANDIDATE_COLUMNS = `
  ua.id, ua.firstName, ua.lastName, ua.createdAt, ua.updatedAt, ua.loggedIn, ua.gameStats, ua.xp, ua.level, ua.profileImage,
  up.native_language, up.target_language, up.target_language_proficiency, up.age, up.gender, up.profession, up.mbti, up.zodiac, up.visibility,
  up.default_time_zone, up.rating, up.learning_goal, up.communication_style, up.commitment_level, up.bio,
  COALESCE(badge_counts.cnt, 0) AS badgeCount,
  badge_strip.icons AS badgeIcons,
  (
    SELECT GROUP_CONCAT(DISTINCT i.interest_name ORDER BY i.interest_name SEPARATOR '||')
      FROM UserInterest ui
      INNER JOIN Interest i ON i.id = ui.interest_id
     WHERE ui.user_id = ua.id
  ) AS interestNames`;

const CANDIDATE_JOINS = `
  FROM useraccount ua
  INNER JOIN UserProfile up ON up.id = ua.id
  LEFT JOIN (SELECT userId, COUNT(*) AS cnt FROM UserBadge GROUP BY userId) badge_counts ON badge_counts.userId = ua.id
  LEFT JOIN (
    SELECT ub.userId, SUBSTRING(GROUP_CONCAT(b.icon ORDER BY ub.earnedAt DESC SEPARATOR ' '), 1, 64) AS icons
      FROM UserBadge ub
      INNER JOIN Badge b ON b.id = ub.badgeId
     GROUP BY ub.userId
  ) badge_strip ON badge_strip.userId = ua.id`;

/** Discover's optional filters as SQL (already validated by the caller). */
function filterSql({ learningGoal, communicationStyle, commitmentLevel, commitmentFlex = 0, search } = {}) {
  let sql = '';
  const params = [];
  if (learningGoal) {
    sql += ' AND up.learning_goal = ?';
    params.push(learningGoal);
  }
  if (communicationStyle) {
    sql += ' AND up.communication_style = ?';
    params.push(communicationStyle);
  }
  if (Number.isInteger(commitmentLevel)) {
    if (!commitmentFlex) {
      sql += ' AND up.commitment_level = ?';
      params.push(commitmentLevel);
    } else {
      sql += ' AND up.commitment_level IS NOT NULL AND ABS(up.commitment_level - ?) <= ?';
      params.push(commitmentLevel, commitmentFlex);
    }
  }
  const term = typeof search === 'string' ? search.trim().slice(0, 120) : '';
  if (term) {
    const pattern = `%${term.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
    // Names only: matching on email would let anyone test whether an address belongs to a user
    // (task 042).
    sql += ` AND (ua.firstName LIKE ? OR ua.lastName LIKE ?
                  OR CONCAT(COALESCE(ua.firstName, ''), ' ', COALESCE(ua.lastName, '')) LIKE ?)`;
    params.push(pattern, pattern, pattern);
  }
  return { sql, params };
}

/** Rows of `table` for these user ids, grouped by user_id (one query). */
async function rowsByUser(sql, userIds) {
  const grouped = new Map(userIds.map((id) => [Number(id), []]));
  if (userIds.length === 0) return grouped;
  const [rows] = await pool.query(sql, [userIds]);
  for (const row of rows) grouped.get(Number(row.user_id))?.push(row);
  return grouped;
}

/**
 * Ranked partner suggestions for `viewerId` (task 028). A fixed number of queries whatever the
 * candidate count: the viewer, the candidates, everyone's interests, everyone's availability.
 * Returns { viewer, matches }: viewer = the viewer's profile row (null without a profile, and
 * then no matches); matches = candidate rows (Discover's columns) + { score, reasons }.
 */
export async function findMatches(
  viewerId,
  { filters = {}, sort = 'best_match', limit, offset = 0, at = new Date(), weights = MATCHING_WEIGHTS } = {}
) {
  const id = Number(viewerId);
  const [viewerRows] = await pool.execute(VIEWER_SQL, [id]);
  const viewer = viewerRows[0] ?? null;
  if (!viewer) return { viewer: null, matches: [] };

  const filter = filterSql(filters);
  const [candidates] = await pool.execute(
    `SELECT ${CANDIDATE_COLUMNS} ${CANDIDATE_JOINS} WHERE ${ELIGIBLE_SQL} ${filter.sql}`,
    [id, id, id, id, id, ...filter.params]
  );

  const userIds = [id, ...candidates.map((c) => Number(c.id))];
  const [interests, availability] = await Promise.all([
    rowsByUser('SELECT user_id, interest_id FROM UserInterest WHERE user_id IN (?)', userIds),
    rowsByUser('SELECT user_id, day_of_week, start_time, end_time FROM UserAvailability WHERE user_id IN (?)', userIds),
  ]);
  const zoneCache = new Map();
  const withExtras = (row) => ({
    ...row,
    interestIds: (interests.get(Number(row.id)) ?? []).map((r) => Number(r.interest_id)),
    week: weeklyIntervals(availability.get(Number(row.id)) ?? [], row.default_time_zone, at, zoneCache),
  });

  const scoringViewer = withExtras(viewer);
  const scored = candidates.map((row) => ({ ...row, ...scorePair(scoringViewer, withExtras(row), weights, { at }) }));
  const ranked = rankMatches(scored, sort);
  const start = Math.max(0, Number(offset) || 0);
  const matches = limit === undefined ? ranked.slice(start) : ranked.slice(start, start + Math.max(0, Number(limit) || 0));
  return { viewer, matches };
}

/** @deprecated Legacy GET /api/findMatch only (no caller). D6KELE-73 removes or replaces it. */
let checkFriends = async (user_native, user_target, user_id) => {
    console.log("seventh check")
    console.log("user_native: ", user_native)
    let profiles = await db.UserProfile.findAll({
        where: {native_language : user_target},
        order: [['id', 'ASC']],
        include: [{ model: db.Interest, through: { attributes: [] } }]
    })
    console.log("eighth check")
    console.log(profiles.length, " users found")
    let user = await db.UserProfile.findOne({
        where : {id : user_id},
        include: [{ model: db.Interest, through: { attributes: [] } }]
    })
    let scores = [];
    let matches = [];
    let accounts = [];
    for (let i = 0; i < profiles.length; i++) {
        let profile = profiles[i]
        //console.log("Id: ", profiles[i].id)
        let account = await db.UserAccount.findOne({
            where: {id: profiles[i].id}
        })
        accounts.push(account);
        const userInterestNames = (user.Interests || []).map(i => i.interest_name)
        const profileInterestNames = (profile.Interests || []).map(i => i.interest_name)
        const shared = profileInterestNames.filter(n => userInterestNames.includes(n))
        let score = 6*(+ (profile.gender == user.gender)) + 5*(+ (profile.profession == user.profession)) + 2*shared.length - 0.3*(Math.abs(user.age-profile.age));
        if (user.learning_goal && profile.learning_goal && user.learning_goal === profile.learning_goal) {
            score += 4;
        }
        if (user.communication_style && profile.communication_style && user.communication_style === profile.communication_style) {
            score += 4;
        }
        const uc = user.commitment_level;
        const pc = profile.commitment_level;
        if (uc != null && uc !== '' && pc != null && pc !== '') {
            const u = Number(uc);
            const p = Number(pc);
            if (u === p) score += 35;
            else score += Math.max(0, 10 - Math.abs(u - p) * 2);
        }
        scores.push(score);
        /* console.log("Name: ", account.firstName, " ", account.lastName)
        console.log("Age: ", profiles[i].age)
        console.log("Gender: ", profiles[i].gender)
        console.log("Profession: ", profiles[i].profession)
        console.log("\n") */
    }
    let scorescopy = [...scores];
    let sortedscores = scorescopy.sort();
    let bestscores = sortedscores.slice(Math.max(sortedscores.length - 5, 1));
    for (let j = 4; j>= 0; j--) {
        let index = scores.indexOf(bestscores[j]);
        let fullName = accounts[index].firstName + " " + accounts[index].lastName;
        matches.push([fullName, withoutPrivateFields(profiles[index].dataValues)]);
    }
    //return (user)
    //console.log(matches)
    return matches;
}



const matchingService = {checkFriends};
export default matchingService;

//above code will return all instances

//maybe use findByPk to get a single entry using a primary key?
    // this can be incremented to go throught the entire table

    // let checkFriends = (id, native_language, target_language) => {
    //     return new Promise (async (resolve, reject) => {
    //         try{
    //             let array = []
    //             let user = await db.UserProfile.findByPk({
    //                 where: {id : id, native_language : target_language, target_language : native_language},
    //                 order: {limit: 5}
    //             })
    //             array.push(this.getDataValue('firstName'));
    //             console.log(user)
    //             if (user){
    //                 resolve(true)
    //             }else {
    //                 resolve(false)
    //             }
    //         }catch(e){
    //             reject(e);
    //         }
    //     })
    // }