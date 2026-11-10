import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { awardBadgesSafely, shapeDashboardMilestones } from '../src/Service/milestoneService.js';

// A getAllBadgesWithProgress row.
const badge = (id, criteriaValue, currentProgress, extra = {}) => ({
  id,
  name: `Badge ${id}`,
  description: 'd',
  icon: '🏅',
  tier: 'bronze',
  category: 'games',
  criteriaType: 'games_played',
  criteriaValue,
  currentProgress,
  earned: false,
  earnedAt: null,
  ...extra,
});
const earned = (id, iso) => badge(id, 1, 1, { earned: true, earnedAt: new Date(iso) });

describe('shapeDashboardMilestones', () => {
  test('recent: earned badges, newest first, at most 3, earnedAt as ISO UTC', () => {
    const { recent } = shapeDashboardMilestones([
      earned(1, '2026-09-01T10:00:00Z'),
      earned(2, '2026-10-20T10:00:00Z'),
      earned(3, '2026-08-01T10:00:00Z'),
      earned(4, '2026-10-01T10:00:00Z'),
      badge(5, 10, 3),
    ]);
    assert.deepEqual(recent.map((b) => b.badgeId), [2, 4, 1]);
    assert.deepEqual(recent[0], { badgeId: 2, name: 'Badge 2', icon: '🏅', tier: 'bronze', earnedAt: '2026-10-20T10:00:00.000Z' });
  });

  test('recent: the same earnedAt → higher id first', () => {
    const { recent } = shapeDashboardMilestones([earned(1, '2026-10-01T10:00:00Z'), earned(2, '2026-10-01T10:00:00Z')]);
    assert.deepEqual(recent.map((b) => b.badgeId), [2, 1]);
  });

  test('next: not earned, highest progress/goal first, at most 2, with progress and goal', () => {
    const { next } = shapeDashboardMilestones([
      badge(1, 10, 3), // 0.3
      badge(2, 5, 4), // 0.8
      badge(3, 100, 42), // 0.42
      earned(4, '2026-10-01T10:00:00Z'), // 1.0 but earned: never in next
    ]);
    assert.deepEqual(next, [
      { badgeId: 2, name: 'Badge 2', icon: '🏅', tier: 'bronze', progress: 4, goal: 5 },
      { badgeId: 3, name: 'Badge 3', icon: '🏅', tier: 'bronze', progress: 42, goal: 100 },
    ]);
  });

  test('next: equal ratios → the easier goal, then the lower id (task 015, D3)', () => {
    const { next } = shapeDashboardMilestones([badge(9, 25, 0), badge(8, 5, 0), badge(7, 5, 0), badge(6, 1, 0)]);
    assert.deepEqual(next.map((b) => b.badgeId), [6, 7]);
  });

  test('next: a met but unawarded goal is left out, not shown as 1/1 (task 015, D7)', () => {
    const { next } = shapeDashboardMilestones([badge(1, 1, 1), badge(2, 10, 10), badge(3, 10, 6), badge(4, 10, 3)]);
    assert.deepEqual(next.map((b) => [b.badgeId, b.progress, b.goal]), [[3, 6, 10], [4, 3, 10]]);
  });

  test('a new user: no recent, next = the level badges (level 1 is already 1/2 of Level 2, D2)', () => {
    const level = (id, value) => badge(id, value, 1, { criteriaType: 'level_reached', category: 'level' });
    const { recent, next } = shapeDashboardMilestones([
      badge(1, 1, 0), badge(2, 5, 0), level(14, 2), level(15, 5), level(16, 10),
    ]);
    assert.deepEqual(recent, []);
    assert.deepEqual(next.map((b) => [b.badgeId, b.progress, b.goal]), [[14, 1, 2], [15, 1, 5]]);
  });

  test('no active badges → the contract empty shape', () => {
    assert.deepEqual(shapeDashboardMilestones([]), { recent: [], next: [] });
  });

  test('everything earned → next is empty', () => {
    const { next } = shapeDashboardMilestones([earned(1, '2026-10-01T10:00:00Z')]);
    assert.deepEqual(next, []);
  });

  test('a missing icon is null; a badge with a non-positive goal is never in next', () => {
    const { next } = shapeDashboardMilestones([badge(1, 0, 0), badge(2, 3, 1, { icon: undefined })]);
    assert.deepEqual(next.map((b) => [b.badgeId, b.icon]), [[2, null]]);
  });
});

describe('awardBadgesSafely (task 037, D3 and review)', () => {
  test('awards every user, all at once', async () => {
    const started = [];
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const done = awardBadgesSafely([7, 3], async (id) => { started.push(id); await gate; });
    await Promise.resolve();
    // Both started before either finished: the users don't wait for each other (review).
    assert.deepEqual(started, [7, 3]);
    release();
    await done;
  });

  test("one user's failure doesn't stop the next or reject", async () => {
    const calls = [];
    const logged = [];
    const warn = console.warn;
    console.warn = (...args) => logged.push(args);
    try {
      await awardBadgesSafely([7, 3], async (id) => {
        calls.push(id);
        if (id === 7) throw new Error('boom');
      });
    } finally {
      console.warn = warn;
    }
    assert.deepEqual(calls, [7, 3]);
    // The whole error (with its stack) is logged, not only the message (review).
    assert.equal(logged.length, 1);
    assert.ok(logged[0].some((a) => a instanceof Error && a.message === 'boom'));
  });
});
