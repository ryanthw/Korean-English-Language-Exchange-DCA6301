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
