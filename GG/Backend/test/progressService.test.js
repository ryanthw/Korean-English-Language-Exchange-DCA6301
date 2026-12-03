import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { xpForLevel, XP_PER_LEVEL } from '../src/Service/gameConfig.js';
import {
  normalizeRange,
  parseGameStats,
  shapeLearning,
  countActivities,
  buildTrendPoints,
} from '../src/Service/progressService.js';

describe('xpForLevel', () => {
  test('is level × XP_PER_LEVEL, matching the game routes', () => {
    assert.equal(XP_PER_LEVEL, 500);
    assert.equal(xpForLevel(1), 500);
    assert.equal(xpForLevel(3), 1500);
  });

  test('treats missing or invalid levels as level 1', () => {
    for (const level of [undefined, null, 0, -2, 'x']) assert.equal(xpForLevel(level), 500, String(level));
  });
});

describe('shapeLearning', () => {
  test('a brand-new user gets a complete zero shape', () => {
    assert.deepEqual(shapeLearning(null), {
      wordsLearned: 0,
      gamesPlayed: 0,
      xp: 0,
      level: 1,
      xpIntoLevel: 0,
      xpPerLevel: 500,
      avgPronunciationScore: null,
    });
  });

  test('combines the account, game aggregates and tutor vocabulary', () => {
    const account = { xp: 240, level: 3, gameStats: '{"games_played":42,"term_matching_played":9}' };
    // MySQL returns SUM/AVG as strings
    const learning = shapeLearning(account, { termMatchingCorrect: '61', avgPronunciationScore: '77.6667' }, 25);
    assert.deepEqual(learning, {
      wordsLearned: 86,
      gamesPlayed: 42,
      xp: 240,
      level: 3,
      xpIntoLevel: 240,
      xpPerLevel: 1500,
      avgPronunciationScore: 78,
    });
  });

  test('average pronunciation score stays null until there is a drill', () => {
    assert.equal(shapeLearning({ xp: 0, level: 1 }, { avgPronunciationScore: null }).avgPronunciationScore, null);
    assert.equal(shapeLearning({ xp: 0, level: 1 }, { avgPronunciationScore: '0.0000' }).avgPronunciationScore, 0);
  });

  test('bad gameStats JSON and negative values become 0', () => {
    const learning = shapeLearning({ xp: -5, level: 2, gameStats: '{oops' }, { termMatchingCorrect: null }, -3);
    assert.equal(learning.gamesPlayed, 0);
    assert.equal(learning.wordsLearned, 0);
    assert.equal(learning.xp, 0);
    assert.equal(learning.xpPerLevel, 1000);
  });
});

describe('parseGameStats', () => {
  test('accepts JSON text or an object, else {}', () => {
    assert.deepEqual(parseGameStats('{"games_played":3}'), { games_played: 3 });
    assert.deepEqual(parseGameStats({ games_played: 3 }), { games_played: 3 });
    for (const v of [null, '', '{bad', '"text"', '42']) assert.deepEqual(parseGameStats(v), {}, String(v));
  });
});

describe('countActivities (D6)', () => {
  test('one per game, tutor session and connected call', () => {
    assert.equal(countActivities({ gamesCompleted: 3, tutorSessions: 1, callsCompleted: 2 }), 6);
  });

  test('chatting counts once a day however many messages', () => {
    assert.equal(countActivities({ chatMessages: 1 }), 1);
    assert.equal(countActivities({ chatMessages: 40 }), 1);
    assert.equal(countActivities({ chatMessages: 40, gamesCompleted: 1 }), 2);
  });

  test('a checked journal entry is one activity (task 063)', () => {
    assert.equal(countActivities({ journalEntries: 1 }), 1);
    assert.equal(countActivities({ journalEntries: 1, gamesCompleted: 2, chatMessages: 5 }), 4);
    assert.equal(countActivities({ journalChecks: 3 }), 0, 're-checks are not activities');
  });

  test('XP, tutor messages, speaking time and call minutes are not activities', () => {
    assert.equal(countActivities({ xpEarned: 500, tutorMessages: 12, speakingSeconds: 300, callMinutes: 25 }), 0);
    assert.equal(countActivities(null), 0);
  });
});

describe('normalizeRange', () => {
  test('accepts 7d, 30d and all; anything else is 30d', () => {
    assert.equal(normalizeRange('7d'), '7d');
    assert.equal(normalizeRange('all'), 'all');
    for (const r of [undefined, '', '90d', 'ALL', 'toString', '__proto__']) assert.equal(normalizeRange(r), '30d', String(r));
  });
});

describe('buildTrendPoints', () => {
  const today = '2026-10-22'; // a Thursday

  test('7d: exactly 7 daily points ending today, gaps filled with zeros', () => {
    const trends = buildTrendPoints(
      [
        { activityDate: '2026-10-22', xpEarned: 40, gamesCompleted: 2 },
        { activityDate: '2026-10-18', xpEarned: 10, chatMessages: 5 },
      ],
      '7d',
      today
    );
    assert.equal(trends.range, '7d');
    assert.equal(trends.bucket, 'day');
    assert.deepEqual(trends.points.map((p) => p.date), [
      '2026-10-16', '2026-10-17', '2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22',
    ]);
    assert.deepEqual(trends.points[2], { date: '2026-10-18', xpEarned: 10, activities: 1 });
    assert.deepEqual(trends.points[6], { date: '2026-10-22', xpEarned: 40, activities: 2 });
    assert.deepEqual(trends.points[0], { date: '2026-10-16', xpEarned: 0, activities: 0 });
  });

  test('30d: exactly 30 daily points ending today', () => {
    const { points } = buildTrendPoints([], '30d', today);
    assert.equal(points.length, 30);
    assert.equal(points[0].date, '2026-09-23');
    assert.equal(points.at(-1).date, today);
  });

  test('all: weekly points from the first active week to this week', () => {
    const trends = buildTrendPoints(
      [
        { activityDate: '2026-10-01', xpEarned: 20, gamesCompleted: 1 }, // week of Sep 28
        { activityDate: '2026-10-04', xpEarned: 5, gamesCompleted: 1 }, // Sunday, same week
        { activityDate: '2026-10-21', xpEarned: 30, tutorSessions: 1 }, // week of Oct 19
      ],
      'all',
      today
    );
    assert.equal(trends.bucket, 'week');
    assert.deepEqual(trends.points, [
      { date: '2026-09-28', xpEarned: 25, activities: 2 },
      { date: '2026-10-05', xpEarned: 0, activities: 0 },
      { date: '2026-10-12', xpEarned: 0, activities: 0 },
      { date: '2026-10-19', xpEarned: 30, activities: 1 },
    ]);
  });

  test('all with no activity: a single zero point for this week', () => {
    assert.deepEqual(buildTrendPoints([], 'all', today).points, [{ date: '2026-10-19', xpEarned: 0, activities: 0 }]);
  });

  test('rows dated after today (time-zone change) count toward today in every range', () => {
    const rows = [{ activityDate: '2026-10-23', xpEarned: 12, gamesCompleted: 1 }];
    assert.deepEqual(buildTrendPoints(rows, '7d', today).points.at(-1), { date: today, xpEarned: 12, activities: 1 });
    assert.deepEqual(buildTrendPoints(rows, 'all', today).points, [{ date: '2026-10-19', xpEarned: 12, activities: 1 }]);
  });

  test('accepts Date activityDate values and falls back to 30d for a bad range', () => {
    const trends = buildTrendPoints([{ activityDate: new Date('2026-10-22T00:00:00Z'), xpEarned: 7 }], 'year', today);
    assert.equal(trends.range, '30d');
    assert.equal(trends.points.at(-1).xpEarned, 7);
  });
});
