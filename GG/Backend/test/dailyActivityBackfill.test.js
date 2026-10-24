import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toInstant, groupSessionsByLocalDay } from '../src/Service/dailyActivityBackfill.js';

describe('toInstant', () => {
  test('keeps valid Dates and rejects invalid ones', () => {
    const d = new Date('2026-10-22T03:30:00Z');
    assert.equal(toInstant(d), d);
    assert.equal(toInstant(new Date('nope')), null);
  });

  test('reads zoneless DATETIME strings as UTC', () => {
    assert.equal(toInstant('2026-10-22 03:30:00').toISOString(), '2026-10-22T03:30:00.000Z');
  });

  test('respects an explicit zone or Z suffix', () => {
    assert.equal(toInstant('2026-10-22T03:30:00Z').toISOString(), '2026-10-22T03:30:00.000Z');
    assert.equal(toInstant('2026-10-21T23:30:00-04:00').toISOString(), '2026-10-22T03:30:00.000Z');
  });

  test('returns null for empty or unusable values', () => {
    for (const v of [null, undefined, '', '   ', 'not a date', 12]) {
      assert.equal(toInstant(v), null, `value ${String(v)}`);
    }
  });
});

describe('groupSessionsByLocalDay', () => {
  test('groups by user and the user’s local date', () => {
    const rows = groupSessionsByLocalDay([
      // New York user: 23:30 EDT on Oct 21 and 09:00 EDT on Oct 22
      { userId: 1, completedAt: '2026-10-22 03:30:00', xpEarned: 40, timeZone: 'America/New_York' },
      { userId: 1, completedAt: '2026-10-22 13:00:00', xpEarned: 25, timeZone: 'America/New_York' },
      // Seoul user: both on Oct 22 local time (00:30 and 23:00 KST)
      { userId: 2, completedAt: new Date('2026-10-21T15:30:00Z'), xpEarned: 10, timeZone: 'Asia/Seoul' },
      { userId: 2, completedAt: new Date('2026-10-22T14:00:00Z'), xpEarned: 15, timeZone: 'Asia/Seoul' },
    ]);
    assert.deepEqual(rows, [
      { userId: 1, activityDate: '2026-10-21', xpEarned: 40, gamesCompleted: 1 },
      { userId: 1, activityDate: '2026-10-22', xpEarned: 25, gamesCompleted: 1 },
      { userId: 2, activityDate: '2026-10-22', xpEarned: 25, gamesCompleted: 2 },
    ]);
  });

  test('users without a profile zone are grouped in UTC', () => {
    const rows = groupSessionsByLocalDay([
      { userId: 3, completedAt: '2026-10-22 03:30:00', xpEarned: 5, timeZone: null },
      { userId: 3, completedAt: '2026-10-22 03:45:00', xpEarned: 5 },
    ]);
    assert.deepEqual(rows, [{ userId: 3, activityDate: '2026-10-22', xpEarned: 10, gamesCompleted: 2 }]);
  });

  test('skips sessions without a usable completedAt or user', () => {
    const rows = groupSessionsByLocalDay([
      { userId: 4, completedAt: null, xpEarned: 50 },
      { userId: 4, completedAt: 'garbage', xpEarned: 50 },
      { userId: null, completedAt: '2026-10-22 10:00:00', xpEarned: 50 },
      { userId: 4, completedAt: '2026-10-22 10:00:00', xpEarned: 7 },
    ]);
    assert.deepEqual(rows, [{ userId: 4, activityDate: '2026-10-22', xpEarned: 7, gamesCompleted: 1 }]);
  });

  test('treats missing or negative XP as 0 but still counts the game', () => {
    const rows = groupSessionsByLocalDay([
      { userId: 5, completedAt: '2026-10-22 10:00:00', xpEarned: null },
      { userId: 5, completedAt: '2026-10-22 11:00:00', xpEarned: -20 },
    ]);
    assert.deepEqual(rows, [{ userId: 5, activityDate: '2026-10-22', xpEarned: 0, gamesCompleted: 2 }]);
  });

  test('returns rows sorted by user, then date, and handles no input', () => {
    const rows = groupSessionsByLocalDay([
      { userId: 9, completedAt: '2026-10-20 10:00:00', xpEarned: 1 },
      { userId: 6, completedAt: '2026-10-22 10:00:00', xpEarned: 1 },
      { userId: 6, completedAt: '2026-10-19 10:00:00', xpEarned: 1 },
    ]);
    assert.deepEqual(
      rows.map((r) => `${r.userId}:${r.activityDate}`),
      ['6:2026-10-19', '6:2026-10-22', '9:2026-10-20']
    );
    assert.deepEqual(groupSessionsByLocalDay([]), []);
  });
});
