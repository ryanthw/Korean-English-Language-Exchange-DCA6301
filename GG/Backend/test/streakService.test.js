// Unit tests for the streak rules (task 021, AC1, AC2). No database needed.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { localDateFor } from '../src/Service/localDate.js';
import { computeStreak, isPracticeDay, STREAK_WINDOW_DAYS } from '../src/Service/streakService.js';

const TODAY = '2026-10-30';

describe('computeStreak', () => {
  test('3 consecutive days ending today → 3, practiced today (AC1)', () => {
    assert.deepEqual(computeStreak(['2026-10-28', '2026-10-29', '2026-10-30'], TODAY), { days: 3, practicedToday: true });
  });

  test('3 consecutive days ending yesterday → 3, not practiced today (AC1)', () => {
    assert.deepEqual(computeStreak(['2026-10-27', '2026-10-28', '2026-10-29'], TODAY), { days: 3, practicedToday: false });
  });

  test('last activity 2 days ago → 0 (AC1)', () => {
    assert.deepEqual(computeStreak(['2026-10-26', '2026-10-27', '2026-10-28'], TODAY), { days: 0, practicedToday: false });
  });

  test('a gap stops the count', () => {
    assert.deepEqual(computeStreak(['2026-10-25', '2026-10-26', '2026-10-28', '2026-10-29', '2026-10-30'], TODAY), {
      days: 3,
      practicedToday: true,
    });
  });

  test('order and duplicates do not matter', () => {
    assert.deepEqual(computeStreak(['2026-10-30', '2026-10-29', '2026-10-30', '2026-10-29'], TODAY), { days: 2, practicedToday: true });
  });

  test('crosses month and year boundaries', () => {
    assert.deepEqual(computeStreak(['2025-12-31', '2026-01-01'], '2026-01-01'), { days: 2, practicedToday: true });
    assert.deepEqual(computeStreak(['2026-02-28', '2026-03-01'], '2026-03-01'), { days: 2, practicedToday: true });
  });

  test('a date after today counts as today (the user moved to a zone that is behind)', () => {
    assert.deepEqual(computeStreak(['2026-10-29', '2026-10-31'], TODAY), { days: 2, practicedToday: true });
  });

  test('Date objects (DATEONLY read back as a Date) work', () => {
    assert.deepEqual(computeStreak([new Date('2026-10-30T00:00:00Z')], TODAY), { days: 1, practicedToday: true });
  });

  test('no dates → 0', () => {
    assert.deepEqual(computeStreak([], TODAY), { days: 0, practicedToday: false });
    assert.deepEqual(computeStreak(undefined, TODAY), { days: 0, practicedToday: false });
  });
});

describe('computeStreak across time zones (AC2)', () => {
  // 00:30 UTC on 10-27: still 10-26 (20:30) in New York, already 10-27 (09:30) in Seoul.
  const at = new Date('2026-10-27T00:30:00Z');

  test('New York: activity on local 10-24..10-26 is a streak through today', () => {
    const today = localDateFor(at, 'America/New_York');
    assert.equal(today, '2026-10-26');
    assert.deepEqual(computeStreak(['2026-10-24', '2026-10-25', '2026-10-26'], today), { days: 3, practicedToday: true });
  });

  test('Seoul: activity on local 10-25..10-27 is a streak through today', () => {
    const today = localDateFor(at, 'Asia/Seoul');
    assert.equal(today, '2026-10-27');
    assert.deepEqual(computeStreak(['2026-10-25', '2026-10-26', '2026-10-27'], today), { days: 3, practicedToday: true });
  });

  test('New York: just past UTC midnight, yesterday-local practice keeps the streak alive', () => {
    // Practiced 10-23..10-25 local, nothing yet on 10-26: still a 3-day streak, not broken.
    const today = localDateFor(at, 'America/New_York');
    assert.deepEqual(computeStreak(['2026-10-23', '2026-10-24', '2026-10-25'], today), { days: 3, practicedToday: false });
  });

  test('the same instant read in UTC would see a different day', () => {
    assert.equal(localDateFor(at, 'UTC'), '2026-10-27');
    // A New York user's 10-24..10-26 streak, wrongly read against UTC's today, would not count today.
    assert.deepEqual(computeStreak(['2026-10-24', '2026-10-25', '2026-10-26'], localDateFor(at, 'UTC')), {
      days: 3,
      practicedToday: false,
    });
  });
});

describe('isPracticeDay', () => {
  test('any practice counter > 0 counts', () => {
    for (const name of ['gamesCompleted', 'tutorSessions', 'callsCompleted', 'chatMessages', 'tutorMessages', 'journalEntries']) {
      assert.equal(isPracticeDay({ [name]: 1 }), true, name);
    }
  });

  test('XP, speaking seconds or call minutes alone do not count', () => {
    assert.equal(isPracticeDay({ xpEarned: 50, speakingSeconds: 30, callMinutes: 5 }), false);
    assert.equal(isPracticeDay({ journalChecks: 3 }), false, 'journal checks are the limit counter, not practice');
    assert.equal(isPracticeDay({}), false);
    assert.equal(isPracticeDay(null), false);
  });
});

test('the window is a year and a day', () => {
  assert.equal(STREAK_WINDOW_DAYS, 366);
});
