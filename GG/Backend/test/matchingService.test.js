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
