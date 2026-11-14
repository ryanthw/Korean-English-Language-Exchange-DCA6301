// Unit tests for the dashboard summary assembly and profile shaping (task 009, steps 1–2).
// getSummary takes injected section loaders (plan D6), so no database is needed.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_SECTIONS,
  SECTION_LOADERS,
  getSummary,
  shapeProfileSummary,
} from '../src/Service/dashboardService.js';
import { assertSummaryShape, EMPTY_SHAPES } from './dashboardContract.js';

const at = new Date('2026-10-21T16:00:00Z');

describe('shapeProfileSummary', () => {
  test('a complete profile: only the contract fields', () => {
    const account = { firstName: 'Minji', profileImage: '/uploads/m.png', email: 'm@example.com', lastName: 'Kim' };
    const profile = { native_language: 'Korean', target_language: 'English', target_language_proficiency: 'Beginner', age: 30 };
    assert.deepEqual(shapeProfileSummary(account, profile), {
      firstName: 'Minji', photo: '/uploads/m.png', nativeLanguage: 'Korean',
      targetLanguage: 'English', proficiency: 'Beginner', profileComplete: true,
    });
  });

  test('no UserProfile row → incomplete, languages null', () => {
    assert.deepEqual(shapeProfileSummary({ firstName: 'New', profileImage: null }, null), {
      firstName: 'New', photo: null, nativeLanguage: null, targetLanguage: null, proficiency: null, profileComplete: false,
    });
  });

  test('a profile without a target language is incomplete', () => {
    const shaped = shapeProfileSummary({ firstName: 'A' }, { native_language: 'English', target_language: '  ' });
    assert.equal(shaped.profileComplete, false);
    assert.equal(shaped.targetLanguage, null);
    assert.equal(shaped.nativeLanguage, 'English');
  });

  test('blank strings become null; a missing account gives an empty first name', () => {
    assert.equal(shapeProfileSummary({ firstName: 'A', profileImage: '' }, null).photo, null);
    assert.equal(shapeProfileSummary(null, null).firstName, '');
  });
});

describe('EMPTY_SECTIONS', () => {
  test('match the contract’s empty shapes', () => {
    for (const [name, shape] of Object.entries(EMPTY_SHAPES)) assert.deepEqual(EMPTY_SECTIONS[name](), shape, name);
    assert.deepEqual(EMPTY_SECTIONS.recommendations(), []);
    assert.equal(EMPTY_SECTIONS.profile().profileComplete, false);
  });

  test('trends: 30 zero points ending today', () => {
    const trends = EMPTY_SECTIONS.trends('30d', '2026-10-21');
    assert.equal(trends.points.length, 30);
    assert.equal(trends.points.at(-1).date, '2026-10-21');
    assert.ok(trends.points.every((p) => p.xpEarned === 0 && p.activities === 0));
  });

  test('every call returns a fresh object', () => {
    const a = EMPTY_SECTIONS.upcoming();
    a.pending.items.push('x');
    assert.deepEqual(EMPTY_SECTIONS.upcoming().pending.items, []);
  });
});

test('every section is wired', () => {
  for (const name of ['profile', 'learning', 'social', 'streak', 'trends', 'milestones', 'upcoming', 'recommendations', 'activity']) assert.equal(typeof SECTION_LOADERS[name], 'function', name);
});

/** Loaders that return recognizable values and record their calls. */
function fakeLoaders(overrides = {}) {
  const calls = {};
  const record = (name, value) => (...args) => {
    calls[name] = args;
    return Promise.resolve(typeof value === 'function' ? value(...args) : value);
  };
  const loaders = {
    profile: record('profile', { ...EMPTY_SECTIONS.profile(), firstName: 'Ana', profileComplete: false }),
    learning: record('learning', { ...EMPTY_SHAPES.learning, gamesPlayed: 7 }),
    social: record('social', { ...EMPTY_SHAPES.social, friends: 2 }),
    streak: record('streak', { days: 4, practicedToday: true }),
    trends: record('trends', (userId, { range }) => EMPTY_SECTIONS.trends(range, '2026-10-21')),
    milestones: record('milestones', EMPTY_SHAPES.milestones),
    upcoming: record('upcoming', EMPTY_SECTIONS.upcoming()),
    activity: record('activity', []),
    recommendations: record('recommendations', [
      { key: 'play-today', priority: 9, reasonKey: 'playGameToday', params: {}, action: { route: '/games' } },
    ]),
    ...overrides,
  };
  return { loaders, calls };
}

const throwing = (message = 'boom') => () => Promise.reject(new Error(message));

/** Runs fn with console.error captured; returns what was logged. */
async function captureErrors(fn) {
  const original = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    return { result: await fn(), logged };
  } finally {
    console.error = original;
  }
}

describe('getSummary', () => {
  test('assembles every section, in the contract’s key order', async () => {
    const { loaders } = fakeLoaders();
    const summary = await getSummary(42, { range: '7d', at, loaders });
    assert.deepEqual(Object.keys(summary), [
      'profile', 'learning', 'social', 'streak', 'trends', 'milestones', 'upcoming', 'recommendations', 'activity',
    ]);
    assertSummaryShape(summary);
    assert.equal(summary.profile.firstName, 'Ana');
    assert.equal(summary.learning.gamesPlayed, 7);
    assert.equal(summary.streak.days, 4);
    assert.equal(summary.trends.points.length, 7);
    assert.equal(summary.recommendations[0].key, 'play-today');
  });

  test('passes the user id, normalized range and one `at` to every section', async () => {
    const { loaders, calls } = fakeLoaders();
    await getSummary(42, { range: 'bogus', at, loaders });
    for (const name of ['profile', 'learning', 'social', 'streak', 'trends', 'milestones', 'upcoming', 'activity']) {
      assert.equal(calls[name][0], 42, name);
      assert.deepEqual(calls[name][1], { range: '30d', at }, name);
    }
    for (const [range, expected] of [['7d', '7d'], ['all', 'all'], [undefined, '30d'], [['7d', '30d'], '30d']]) {
      await getSummary(42, { range, at, loaders });
      assert.equal(calls.trends[1].range, expected, String(range));
    }
  });

  test('recommendations get the finished sections and the same `at`', async () => {
    const { loaders, calls } = fakeLoaders();
    const summary = await getSummary(42, { at, loaders });
    const [userId, sections, options] = calls.recommendations;
    assert.equal(userId, 42);
    assert.deepEqual(Object.keys(sections).sort(), ['learning', 'milestones', 'profile', 'social', 'streak', 'upcoming']);
    for (const name of Object.keys(sections)) assert.equal(sections[name], summary[name], name);
    assert.deepEqual(options, { at });
  });

  test('independent sections start in parallel, recommendations after them', async () => {
    const started = [];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const slow = (name, value) => async () => { started.push(name); await gate; return value; };
    const { loaders } = fakeLoaders({
      profile: slow('profile', EMPTY_SECTIONS.profile()),
      learning: slow('learning', EMPTY_SHAPES.learning),
      recommendations: async () => { started.push('recommendations'); return []; },
    });
    const pending = getSummary(42, { at, loaders });
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(started, ['profile', 'learning']); // both waiting at once, recommendations not yet
    release();
    await pending;
    assert.equal(started.at(-1), 'recommendations');
  });

  test('a section that throws is logged and replaced by its empty shape (AC4)', async () => {
    const { loaders } = fakeLoaders({ learning: throwing('db down'), upcoming: throwing() });
    const { result, logged } = await captureErrors(() => getSummary(42, { at, loaders }));
    assert.deepEqual(result.learning, EMPTY_SHAPES.learning);
    assert.deepEqual(result.upcoming, EMPTY_SHAPES.upcoming);
    assert.equal(result.profile.firstName, 'Ana'); // the other sections are intact
    assert.equal(result.streak.days, 4);
    assertSummaryShape(result);
    assert.ok(logged.some((line) => line.includes('[dashboard] learning failed:') && line.includes('db down')));
    assert.ok(logged.some((line) => line.includes('[dashboard] upcoming failed:')));
  });

  test('a throwing getRecommendations gives recommendations: [] (AC4)', async () => {
    const { loaders } = fakeLoaders({ recommendations: throwing() });
    const { result, logged } = await captureErrors(() => getSummary(42, { at, loaders }));
    assert.deepEqual(result.recommendations, []);
    assert.equal(result.profile.firstName, 'Ana');
    assert.ok(logged.some((line) => line.includes('[dashboard] recommendations failed:')));
  });

  test('a throwing trends section falls back to zero points ending today (UTC)', async () => {
    const { loaders } = fakeLoaders({ trends: throwing() });
    const { result } = await captureErrors(() => getSummary(42, { range: '7d', at, loaders }));
    assert.equal(result.trends.range, '7d');
    assert.equal(result.trends.points.length, 7);
    assert.equal(result.trends.points.at(-1).date, '2026-10-21');
  });

  test('a section that never resolves times out to its empty shape; the others are unaffected', async () => {
    const hang = () => new Promise(() => {});
    const { loaders } = fakeLoaders({ learning: hang, trends: hang });
    const { result, logged } = await captureErrors(() => getSummary(42, { range: '7d', at, loaders, timeoutMs: 10 }));
    assert.deepEqual(result.learning, EMPTY_SHAPES.learning);
    assert.equal(result.trends.points.length, 7);
    assert.equal(result.profile.firstName, 'Ana');
    assert.equal(result.streak.days, 4);
    assert.equal(result.recommendations.length, 1);
    assertSummaryShape(result);
    assert.ok(logged.some((line) => line.includes('[dashboard] learning timed out')));
    assert.ok(logged.some((line) => line.includes('[dashboard] trends timed out')));
  });

  test('a never-resolving getRecommendations gives recommendations: []', async () => {
    const { loaders } = fakeLoaders({ recommendations: () => new Promise(() => {}) });
    const { result, logged } = await captureErrors(() => getSummary(42, { at, loaders, timeoutMs: 10 }));
    assert.deepEqual(result.recommendations, []);
    assert.equal(result.profile.firstName, 'Ana');
    assert.ok(logged.some((line) => line.includes('[dashboard] recommendations timed out')));
  });

  test('recommendations only get what is left of the total budget', async () => {
    const slow = (ms) => () => new Promise((resolve) => setTimeout(() => resolve([{ key: 'late' }]), ms));
    const { loaders } = fakeLoaders({ recommendations: slow(200) });
    const started = Date.now();
    const { result } = await captureErrors(() => getSummary(42, { at, loaders, timeoutMs: 1000, budgetMs: 50 }));
    assert.deepEqual(result.recommendations, []);
    assert.ok(Date.now() - started < 150);
  });

  test('stubbed (null) and empty-returning loaders give empty shapes', async () => {
    const { loaders } = fakeLoaders({ streak: null, social: () => Promise.resolve(undefined), activity: () => null });
    const summary = await getSummary(42, { at, loaders });
    assert.deepEqual(summary.streak, EMPTY_SHAPES.streak);
    assert.deepEqual(summary.social, EMPTY_SHAPES.social);
    assert.deepEqual(summary.activity, []);
  });

  test('every section failing still returns a complete summary', async () => {
    const loaders = Object.fromEntries(Object.keys(SECTION_LOADERS).map((name) => [name, throwing()]));
    const { result } = await captureErrors(() => getSummary(42, { at, loaders }));
    assertSummaryShape(result);
    assert.equal(result.trends.points.length, 30);
    assert.deepEqual(result.recommendations, []);
  });
});
