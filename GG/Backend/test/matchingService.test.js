// Legacy GET /api/findMatch (matchingService.checkFriends) returns other users' profile rows.
// The models are stubbed, so no database is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import matchingService from '../src/Service/matchingService.js';

test('checkFriends never returns another user\'s preferred_partner_gender', async (t) => {
  // Six candidates: the legacy top-5 slicing needs more than five rows.
  const candidates = [1, 2, 3, 4, 5, 6].map((id) => ({
    id,
    age: 20 + id, // the legacy score uses age; without it every score is NaN
    dataValues: { id, native_language: 'English', preferred_partner_gender: 'Female' },
    Interests: [],
  }));
  t.mock.method(db.UserProfile, 'findAll', async () => candidates);
  t.mock.method(db.UserProfile, 'findOne', async () => ({ id: 99, age: 25, Interests: [] }));
  t.mock.method(db.UserAccount, 'findOne', async ({ where }) => ({ firstName: `First${where.id}`, lastName: 'Last' }));

  const matches = await matchingService.checkFriends('Korean', 'English', 99);
  assert.ok(matches.length > 0);
  for (const [, profile] of matches) {
    assert.equal(profile.native_language, 'English');
    assert.equal('preferred_partner_gender' in profile, false);
  }
});

// Weights config (task 028).

const { DEFAULT_WEIGHTS, MATCHING_WEIGHTS, readMatchingWeights } = await import('../src/Service/matchingService.js');
const { getProfileCustomizationOptions, getProfileOptionsForClient } = await import('../src/Service/profileValidation.js');

/** readMatchingWeights with the warnings collected instead of printed. */
const readQuietly = (block) => {
  const warnings = [];
  const weights = readMatchingWeights(block, { warn: (m) => warnings.push(m) });
  return { weights, warnings };
};

test('the config file has every weight, with valid values (no fallbacks used)', () => {
  const { weights, warnings } = readQuietly(getProfileCustomizationOptions().weights);
  assert.deepEqual(warnings, []);
  assert.deepEqual(Object.keys(weights).sort(), Object.keys(DEFAULT_WEIGHTS).sort());
  assert.deepEqual({ ...MATCHING_WEIGHTS }, { ...weights });
});

test('a missing weights block falls back to the defaults, with one warning per key', () => {
  for (const block of [undefined, null, 'oops', []]) {
    const { weights, warnings } = readQuietly(block);
    assert.deepEqual({ ...weights }, { ...DEFAULT_WEIGHTS });
    assert.equal(warnings.length, Object.keys(DEFAULT_WEIGHTS).length);
  }
});

test('invalid values fall back per key; valid overrides are kept', () => {
  const { weights, warnings } = readQuietly({
    ...DEFAULT_WEIGHTS,
    languageSwap: 80,
    mbti: 0,
    zodiac: -1,
    learningGoal: '40',
    communicationStyle: Number.NaN,
    interestCap: 0,
  });
  assert.equal(weights.languageSwap, 80);
  assert.equal(weights.mbti, 0, '0 turns a factor off');
  assert.equal(weights.zodiac, DEFAULT_WEIGHTS.zodiac);
  assert.equal(weights.learningGoal, DEFAULT_WEIGHTS.learningGoal);
  assert.equal(weights.communicationStyle, DEFAULT_WEIGHTS.communicationStyle);
  assert.equal(weights.interestCap, DEFAULT_WEIGHTS.interestCap);
  assert.equal(warnings.length, 4);
  assert.ok(warnings.every((w) => w.startsWith('[matching] weights.')));
});

test('an availability cap at or below the minimum restores both defaults', () => {
  const { weights, warnings } = readQuietly({ ...DEFAULT_WEIGHTS, availabilityMinHours: 3, availabilityCapHours: 2 });
  assert.equal(weights.availabilityMinHours, DEFAULT_WEIGHTS.availabilityMinHours);
  assert.equal(weights.availabilityCapHours, DEFAULT_WEIGHTS.availabilityCapHours);
  assert.equal(warnings.length, 1);
});

test('the profile options sent to the browser don\'t include the weights', () => {
  const options = getProfileOptionsForClient();
  assert.equal('weights' in options, false);
  assert.ok(Array.isArray(options.learningGoals));
  assert.ok('weights' in getProfileCustomizationOptions(), 'the cached config itself is unchanged');
});

// Weekly availability overlap (task 028).

const { weeklyOverlapHours, weeklyIntervals } = await import('../src/Service/matchingService.js');

const slot = (day_of_week, start_time, end_time) => ({ day_of_week, start_time, end_time });
const AT = new Date('2026-11-09T12:00:00Z'); // a Monday, after the US and EU DST changes

test('overlap: same zone, partial, full and none', () => {
  const a = [slot('Monday', '09:00:00', '12:00:00')];
  assert.equal(weeklyOverlapHours(a, 'UTC', [slot('Monday', '11:30:00', '13:00:00')], 'UTC', AT), 0.5);
  assert.equal(weeklyOverlapHours(a, 'UTC', [slot('Monday', '09:00:00', '12:00:00')], 'UTC', AT), 3);
  assert.equal(weeklyOverlapHours(a, 'UTC', [slot('Tuesday', '09:00:00', '12:00:00')], 'UTC', AT), 0);
});

test('overlap sums several days (8 h)', () => {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday'];
  const a = days.map((d) => slot(d, '18:00', '20:00'));
  assert.equal(weeklyOverlapHours(a, 'UTC', a, 'UTC', AT), 8);
});

test('no availability (or only invalid slots) → 0', () => {
  const a = [slot('Monday', '09:00', '12:00')];
  assert.equal(weeklyOverlapHours([], 'UTC', a, 'UTC', AT), 0);
  assert.equal(weeklyOverlapHours(undefined, 'UTC', a, 'UTC', AT), 0);
  const invalid = [slot('Funday', '09:00', '12:00'), slot('Monday', '9am', '12:00'), slot('Monday', '10:00', '10:00')];
  assert.deepEqual(weeklyIntervals(invalid, 'UTC', AT), []);
});

test('one user\'s overlapping slots are counted once', () => {
  const a = [slot('Monday', '09:00', '11:00'), slot('Monday', '10:00', '12:00'), slot('Monday', '11:00', '12:00')];
  assert.equal(weeklyOverlapHours(a, 'UTC', [slot('Monday', '00:00', '23:00')], 'UTC', AT), 3);
});

test('different zones: a Seoul morning crosses midnight in UTC and meets a New York evening', () => {
  // Seoul Mon 07:00–10:00 (UTC+9) = Sun 22:00 – Mon 01:00 UTC. New York Sun 17:00–21:00 (UTC−5) = Sun 22:00 – Mon 02:00 UTC.
  const seoul = [slot('Monday', '07:00', '10:00')];
  const newYork = [slot('Sunday', '17:00', '21:00')];
  assert.equal(weeklyOverlapHours(seoul, 'Asia/Seoul', newYork, 'America/New_York', AT), 3);
  // The same wall-clock times read in the wrong zones don't meet.
  assert.equal(weeklyOverlapHours(seoul, 'UTC', newYork, 'UTC', AT), 0);
});

test('a slot that runs past midnight (end before start) and one ending at 24:00', () => {
  const late = [slot('Sunday', '23:00', '01:00')];
  assert.equal(weeklyOverlapHours(late, 'UTC', [slot('Monday', '00:00', '02:00')], 'UTC', AT), 1);
  const toMidnight = [slot('Sunday', '22:00', '24:00:00')];
  assert.equal(weeklyOverlapHours(toMidnight, 'UTC', [slot('Sunday', '23:00', '23:59:59')], 'UTC', AT), 59 / 60 + 59 / 3600);
});

test('a slot crossing the weekly clock\'s wrap point still overlaps', () => {
  // The weekly clock starts at Thursday 00:00 UTC (epoch 0), so Wed 23:00 – Thu 01:00 wraps.
  const wrap = [slot('Wednesday', '23:00', '01:00')];
  assert.equal(weeklyOverlapHours(wrap, 'UTC', [slot('Thursday', '00:00', '03:00')], 'UTC', AT), 1);
  assert.equal(weeklyOverlapHours(wrap, 'UTC', [slot('Wednesday', '22:00', '23:30')], 'UTC', AT), 0.5);
  assert.equal(weeklyOverlapHours(wrap, 'UTC', wrap, 'UTC', AT), 2);
});

test('DST is read from the week of `at`', () => {
  // New York 09:00 is 14:00 UTC in winter (EST) and 13:00 UTC in summer (EDT).
  const ny = [slot('Monday', '09:00', '10:00')];
  const utc13 = [slot('Monday', '13:00', '14:00')];
  assert.equal(weeklyOverlapHours(ny, 'America/New_York', utc13, 'UTC', AT), 0);
  assert.equal(weeklyOverlapHours(ny, 'America/New_York', utc13, 'UTC', new Date('2026-07-06T12:00:00Z')), 1);
});

test('an unknown time zone falls back to UTC', () => {
  const a = [slot('Monday', '09:00', '10:00')];
  assert.equal(weeklyOverlapHours(a, 'Not/AZone', a, 'UTC', AT), 1);
});

// scorePair, reasons and ranking (task 028).

const { scorePair, rankMatches } = await import('../src/Service/matchingService.js');

const W = DEFAULT_WEIGHTS;
const base = (extra = {}) => ({
  native_language: 'English',
  target_language: 'Korean',
  learning_goal: null,
  communication_style: null,
  commitment_level: null,
  mbti: null,
  zodiac: null,
  gender: null,
  preferred_partner_gender: null,
  default_time_zone: 'UTC',
  interestIds: [],
  availability: [],
  ...extra,
});
const korean = (extra = {}) => base({ native_language: 'Korean', target_language: 'English', ...extra });
const keys = (r) => r.reasons.map((x) => x.key);

/** The v5 Discover SQL score (APIController before task 028), transcribed for the equivalence test. */
function v5Score(viewer, cand) {
  const t = (v) => (v == null ? '' : String(v).trim());
  const lower = (v) => t(v).toLowerCase();
  let raw = 0;
  if (t(cand.native_language) && t(viewer.native_language) && t(cand.target_language) && t(viewer.target_language) &&
      lower(cand.native_language) === lower(viewer.target_language) && lower(cand.target_language) === lower(viewer.native_language)) raw += 50;
  else if ((lower(cand.native_language) === lower(viewer.target_language) && t(viewer.target_language)) ||
           (lower(cand.target_language) === lower(viewer.native_language) && t(viewer.native_language))) raw += 25;
  if (t(viewer.learning_goal) && cand.learning_goal === viewer.learning_goal) raw += 40;
  if (t(viewer.communication_style) && cand.communication_style === viewer.communication_style) raw += 40;
  if (cand.commitment_level != null && viewer.commitment_level != null) raw += Math.max(0, 25 - 5 * Math.abs(cand.commitment_level - viewer.commitment_level));
  if (t(cand.mbti) && t(viewer.mbti) && t(cand.mbti).toUpperCase() === t(viewer.mbti).toUpperCase()) raw += 15;
  if (t(cand.zodiac) && t(viewer.zodiac) && lower(cand.zodiac) === lower(viewer.zodiac)) raw += 15;
  const mine = new Set(viewer.interestIds);
  raw += Math.min(25, 5 * cand.interestIds.filter((id) => mine.has(id)).length);
  return Math.min(100, Math.max(0, Math.round((100 * raw) / 210)));
}

test('without availability or a gender preference, scores equal the v5 Discover SQL (500 generated pairs)', () => {
  let seed = 7;
  const rand = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const pick = (list) => list[rand(list.length)];
  const langs = ['English', 'Korean', 'korean ', '', null];
  const person = () => base({
    native_language: pick(langs),
    target_language: pick(langs),
    learning_goal: pick(['Travel preparation', 'Academic study', null]),
    communication_style: pick(['Mixed', 'Text-heavy', null]),
    commitment_level: pick([1, 2, 3, 4, 5, null]),
    mbti: pick(['INFJ', 'infj', 'ENTP', null]),
    zodiac: pick(['Leo', 'leo', 'Aries', null]),
    interestIds: [1, 2, 3, 4, 5, 6, 7].filter(() => rand(2) === 0),
  });
  for (let i = 0; i < 500; i += 1) {
    const viewer = person();
    const cand = person();
    assert.equal(scorePair(viewer, cand, W).score, v5Score(viewer, cand), JSON.stringify({ viewer, cand }));
  }
});

test('language: swap, one way, none', () => {
  assert.deepEqual(scorePair(base(), korean(), W).reasons[0], { key: 'languageSwap' });
  assert.equal(scorePair(base(), korean(), W).score, Math.round((100 * 50) / 210));
  const oneWay = scorePair(base(), korean({ target_language: 'Japanese' }), W);
  assert.deepEqual(oneWay.reasons[0], { key: 'languageOneWay' });
  assert.equal(oneWay.score, Math.round((100 * 25) / 210));
  assert.equal(scorePair(base(), base(), W).score, 0);
});

test('each other factor earns its weight and its reason', () => {
  const both = (extra) => scorePair(base(extra), base(extra), W);
  assert.deepEqual(keys(both({ learning_goal: 'Academic study' })), ['learningGoal']);
  assert.deepEqual(keys(both({ communication_style: 'Mixed' })), ['communicationStyle']);
  assert.deepEqual(keys(both({ mbti: 'INFJ' })), ['sameMbti']);
  assert.deepEqual(keys(both({ zodiac: 'Leo' })), ['sameZodiac']);
  assert.equal(both({ mbti: 'INFJ' }).score, Math.round((100 * 15) / 210));
  const interests = scorePair(base({ interestIds: [1, 2, 3, 9] }), base({ interestIds: [3, 2, 1, 8] }), W);
  assert.deepEqual(interests.reasons, [{ key: 'sharedInterests', params: { count: 3 } }]);
  assert.equal(interests.score, Math.round((100 * 15) / 210));
  const capped = scorePair(base({ interestIds: [1, 2, 3, 4, 5, 6, 7] }), base({ interestIds: [1, 2, 3, 4, 5, 6, 7] }), W);
  assert.equal(capped.score, Math.round((100 * 25) / 210), 'interests cap at 25');
});

test('commitment: closeness points; the reason only within one step', () => {
  const pair = (a, b) => scorePair(base({ commitment_level: a }), base({ commitment_level: b }), W);
  assert.equal(pair(3, 3).score, Math.round((100 * 25) / 210));
  assert.deepEqual(keys(pair(3, 4)), ['similarCommitment']);
  assert.equal(pair(3, 4).score, Math.round((100 * 20) / 210));
  assert.deepEqual(keys(pair(1, 4)), ['speaks'], 'points but no reason → the fallback');
  assert.equal(pair(1, 4).score, Math.round((100 * 10) / 210));
  assert.equal(pair('2', '2').score, pair(2, 2).score, 'string levels from MySQL work');
  assert.equal(pair(null, 3).score, 0);
});

test('availability: 0.5 h → 0 points, 3 h → partial, 8 h → capped (out of 235)', () => {
  const hoursOn = (n) => Array.from({ length: n * 2 }, (_, i) => slot('Monday', `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, `${String(8 + Math.floor((i + 1) / 2)).padStart(2, '0')}:${(i + 1) % 2 ? '30' : '00'}`));
  const viewer = base({ availability: [slot('Monday', '08:00', '20:00')] });
  const half = scorePair(viewer, base({ availability: [slot('Monday', '09:00', '09:30')] }), W);
  assert.equal(half.score, 0);
  assert.deepEqual(keys(half), ['speaks'], 'no availability reason under 1 h');
  const three = scorePair(viewer, base({ availability: hoursOn(3) }), W);
  assert.equal(three.score, Math.round((100 * 15) / 235));
  assert.deepEqual(three.reasons, [{ key: 'availabilityOverlap', params: { hours: 3 } }]);
  const eight = scorePair(viewer, base({ availability: hoursOn(8) }), W);
  assert.equal(eight.score, Math.round((100 * 25) / 235));
  assert.deepEqual(eight.reasons, [{ key: 'availabilityOverlap', params: { hours: 8 } }]);
  const one = scorePair(viewer, base({ availability: [slot('Monday', '09:00', '10:00')] }), W);
  assert.equal(one.score, Math.round((100 * 5) / 235), '1 h earns max × 1/5');
});

test('availability is skipped (not a penalty) when either user has none', () => {
  const viewer = korean({ learning_goal: 'Travel preparation' });
  const cand = base({ learning_goal: 'Travel preparation' });
  const without = scorePair(viewer, cand, W).score;
  assert.equal(without, Math.round((100 * 90) / 210));
  assert.equal(scorePair({ ...viewer, availability: [slot('Monday', '09:00', '12:00')] }, cand, W).score, without);
  assert.equal(scorePair(viewer, { ...cand, availability: [slot('Monday', '09:00', '12:00')] }, W).score, without);
  // Both have availability but no overlap: the factor applies and earns 0.
  const apart = scorePair(
    { ...viewer, availability: [slot('Monday', '09:00', '12:00')] },
    { ...cand, availability: [slot('Friday', '09:00', '12:00')] },
    W
  ).score;
  assert.equal(apart, Math.round((100 * 90) / 235));
});

test('gender preference raises a matching candidate and never removes anyone', () => {
  const viewer = korean({ preferred_partner_gender: 'Female' });
  const female = scorePair(viewer, base({ gender: 'Female' }), W);
  const male = scorePair(viewer, base({ gender: 'Male' }), W);
  const unset = scorePair(viewer, base({ gender: null }), W);
  assert.equal(female.score, Math.round((100 * 60) / 220));
  assert.equal(male.score, Math.round((100 * 50) / 220));
  assert.ok(female.score > male.score);
  assert.ok(keys(female).includes('genderPreference'));
  assert.equal(keys(male).includes('genderPreference'), false);
  assert.equal(unset.score, male.score);
  // Without a preference the factor is skipped entirely.
  assert.equal(scorePair(korean(), base({ gender: 'Female' }), W).score, Math.round((100 * 50) / 210));
  // Ranking keeps everyone.
  const ranked = rankMatches([{ id: 1, firstName: 'A', ...male }, { id: 2, firstName: 'B', ...female }]);
  assert.deepEqual(ranked.map((m) => m.id), [2, 1]);
});

test('reasons are ordered strongest first', () => {
  const viewer = korean({ learning_goal: 'Travel preparation', interestIds: [1, 2], zodiac: 'Leo' });
  const cand = base({ learning_goal: 'Travel preparation', interestIds: [1, 2], zodiac: 'leo' });
  assert.deepEqual(keys(scorePair(viewer, cand, W)), ['languageSwap', 'learningGoal', 'sameZodiac', 'sharedInterests']);
});

test('the fallback reason names the candidate\'s native language', () => {
  const r = scorePair(base(), base({ native_language: ' English ' }), W);
  assert.equal(r.score, 0);
  assert.deepEqual(r.reasons, [{ key: 'speaks', params: { language: 'English' } }]);
  assert.deepEqual(scorePair(base(), base({ native_language: null }), W).reasons, []);
});

test('a zero weight turns a factor off (no points, no reason, not in the maximum)', () => {
  const noMbti = { ...W, mbti: 0 };
  const r = scorePair(korean({ mbti: 'INFJ' }), base({ mbti: 'INFJ' }), noMbti);
  assert.equal(r.score, Math.round((100 * 50) / 195));
  assert.equal(keys(r).includes('sameMbti'), false);
});

test('changing a weight in the config changes the ranking without code edits (AC2)', () => {
  const viewer = korean({ learning_goal: 'Travel preparation', interestIds: [1, 2, 3, 4, 5] });
  const sameGoal = { id: 1, firstName: 'Goal', ...base({ native_language: 'Japanese', learning_goal: 'Travel preparation' }) };
  const sharedInterests = { id: 2, firstName: 'Interests', ...base({ native_language: 'Japanese', interestIds: [1, 2, 3, 4, 5] }) };
  const rank = (weights) =>
    rankMatches([sameGoal, sharedInterests].map((c) => ({ ...c, ...scorePair(viewer, c, weights) }))).map((m) => m.id);
  const configured = (block) => readMatchingWeights(block, { warn: () => {} });
  assert.deepEqual(rank(configured({ ...W })), [1, 2], 'default: goal 40 beats interests 25');
  assert.deepEqual(rank(configured({ ...W, learningGoal: 10 })), [2, 1], 'goal weight lowered in config');
});

test('rankMatches: best_match by score then name; name by first, last, id', () => {
  const list = [
    { id: 3, firstName: 'Bo', lastName: 'Kim', score: 50 },
    { id: 1, firstName: 'Ana', lastName: 'Lee', score: 50 },
    { id: 2, firstName: 'Cy', lastName: 'Park', score: 90 },
    { id: 4, firstName: 'Ana', lastName: 'Lee', score: 10 },
  ];
  assert.deepEqual(rankMatches(list).map((m) => m.id), [2, 1, 3, 4]);
  assert.deepEqual(rankMatches(list, 'name').map((m) => m.id), [1, 4, 3, 2]);
  assert.deepEqual(list.map((m) => m.id), [3, 1, 2, 4], 'input not mutated');
});

// partnerMatching's criteria re-rank (task 028, plan D6).

const { rankByCriteria } = await import('../src/mcp/tools/partnerMatching.js');

test('rankByCriteria puts criteria matches first, keeps score order within groups, drops nobody', () => {
  const list = [
    { id: 1, score: 90, zodiac: 'Aries', mbti: 'INFJ' },
    { id: 2, score: 80, zodiac: 'Leo', mbti: 'ENTP' },
    { id: 3, score: 70, zodiac: 'leo', mbti: 'INFJ' },
    { id: 4, score: 60, zodiac: null, mbti: null },
  ];
  assert.deepEqual(rankByCriteria(list, { zodiac: 'Leo' }).map((m) => m.id), [2, 3, 1, 4]);
  assert.deepEqual(rankByCriteria(list, { zodiac: 'Leo', mbti: 'infj' }).map((m) => m.id), [3, 1, 2, 4]);
  assert.deepEqual(rankByCriteria(list, {}).map((m) => m.id), [1, 2, 3, 4]);
  assert.deepEqual(rankByCriteria(list, { zodiac: '  ' }).map((m) => m.id), [1, 2, 3, 4]);
  assert.deepEqual(rankByCriteria(list, { mbti: 'XXXX' }).map((m) => m.id), [1, 2, 3, 4]);
});

// partnerMatching keeps only partners with a language fit (task 042, PR #34 review).

const { languageFit, languageFitGroups } = await import('../src/Service/matchingService.js');

test('languageFit: swap, one way either side, none; trimmed and case-insensitive', () => {
  const me = { native_language: 'Korean', target_language: 'English' };
  assert.equal(languageFit(me, { native_language: ' english ', target_language: 'KOREAN' }), 'swap');
  assert.equal(languageFit(me, { native_language: 'English', target_language: 'Japanese' }), 'oneWay');
  assert.equal(languageFit(me, { native_language: 'Spanish', target_language: 'Korean' }), 'oneWay');
  assert.equal(languageFit(me, { native_language: 'Korean', target_language: 'English' }), null);
  assert.equal(languageFit(me, { native_language: null, target_language: '' }), null);
});

test('languageFitGroups: swaps, then one-way fits, each in the given order; no-fit candidates dropped', () => {
  const me = { native_language: 'Korean', target_language: 'English' };
  const c = (id, native, target) => ({ id, native_language: native, target_language: target });
  const list = [
    c(1, 'Korean', 'English'), // same languages: can't exchange, whatever its score
    c(2, 'English', 'Japanese'),
    c(3, 'English', 'Korean'),
    c(4, 'Spanish', 'French'),
    c(5, 'english', 'korean'),
    c(6, 'French', 'Korean'),
  ];
  const [swaps, oneWay] = languageFitGroups(me, list);
  assert.deepEqual(swaps.map((x) => x.id), [3, 5]);
  assert.deepEqual(oneWay.map((x) => x.id), [2, 6]);
  assert.deepEqual(languageFitGroups(me, []), [[], []]);
});

test('the fit does not depend on the weights: a one-way weight of 0 still counts as a fit', () => {
  const me = { native_language: 'Korean', target_language: 'English' };
  const oneWay = { native_language: 'English', target_language: 'Japanese' };
  const weights = { ...DEFAULT_WEIGHTS, languageOneWay: 0 };
  assert.equal(scorePair(me, oneWay, weights).reasons.some((r) => r.key === 'languageOneWay'), false);
  assert.deepEqual(languageFitGroups(me, [oneWay])[1], [oneWay]);
});
