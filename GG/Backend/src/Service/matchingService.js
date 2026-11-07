// Matchmaking Service (task 028, D6KELE-30; docs/features/matching.md). One scoring for
// Discover, the AI Assistant's partnerMatching tool and the dashboard's find-partner card.
// The weights come from config/profile-matching.json → weights; the code only has fallbacks.
import db from '../models/index.js';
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

/** The slots as [start, end) ms on the UTC weekly clock, merged so overlaps count once. */
export function weeklyIntervals(slots, timeZone, at = new Date()) {
  const zone = normalizeTimeZone(timeZone);
  const today = localDateFor(at, zone);
  const raw = [];
  for (const slot of Array.isArray(slots) ? slots : []) {
    const day = parseDay(slot?.day_of_week);
    const start = parseSlotTime(slot?.start_time);
    const end = parseSlotTime(slot?.end_time);
    if (day === null || start === null || end === null || start === end || start >= DAY_SECONDS) continue;
    // The slot's weekday within today − 3 … today + 3 (any seven consecutive days work).
    let date = null;
    for (let offset = -3; offset <= 3; offset += 1) {
      const candidate = addDays(today, offset);
      if (new Date(`${candidate}T00:00:00Z`).getUTCDay() === day) date = candidate;
    }
    // end ≤ start runs past midnight; '24:00' ends at the next midnight.
    const startMs = localToInstant(date, start, zone).getTime();
    const endDate = end > start && end < DAY_SECONDS ? date : addDays(date, 1);
    const endMs = localToInstant(endDate, end % DAY_SECONDS, zone).getTime();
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

const toNumber = (value) => (value === null || value === undefined || value === '' ? null : Number(value));

/**
 * Score `candidate` for `viewer` (task 028, matching.md). Both are plain objects:
 * { native_language, target_language, learning_goal, communication_style, commitment_level,
 *   mbti, zodiac, gender, preferred_partner_gender (viewer), default_time_zone,
 *   interestIds: Set|Array, availability: [{ day_of_week, start_time, end_time }] }.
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
  const theyTeachMe = same(candidate.native_language, viewer.target_language, true);
  const iTeachThem = same(candidate.target_language, viewer.native_language, true);
  const languageMax = Math.max(weights.languageSwap, weights.languageOneWay);
  if (theyTeachMe && iTeachThem) {
    add('language', weights.languageSwap, languageMax, { key: 'languageSwap' });
  } else if (theyTeachMe || iTeachThem) {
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

  const myWeek = weeklyIntervals(viewer.availability, viewer.default_time_zone, at);
  const theirWeek = weeklyIntervals(candidate.availability, candidate.default_time_zone, at);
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