import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildSoloGameSession } from '../src/Service/gameSessionService.js';

const at = new Date('2026-10-22T14:00:00Z');
const base = { userId: 7, gameType: 'grammar-quiz', score: 3, totalQuestions: 4, xpAwarded: 40, at };

describe('buildSoloGameSession', () => {
  test('stores correct answers and a 0-100 score', () => {
    assert.deepEqual(buildSoloGameSession(base), {
      userId: 7,
      gameType: 'grammar-quiz',
      score: 75,
      correct: 3,
      total: 4,
      xpEarned: 40,
      status: 'completed',
      completedAt: at,
    });
  });

  test('zero, partial (rounded) and perfect scores', () => {
    assert.equal(buildSoloGameSession({ ...base, score: 0 }).score, 0);
    assert.equal(buildSoloGameSession({ ...base, score: 1, totalQuestions: 3 }).score, 33);
    assert.equal(buildSoloGameSession({ ...base, score: 2, totalQuestions: 3 }).score, 67);
    assert.equal(buildSoloGameSession({ ...base, score: 4 }).score, 100);
  });

  test('clamps correct answers to 0..total', () => {
    const over = buildSoloGameSession({ ...base, score: 9 });
    assert.equal(over.correct, 4);
    assert.equal(over.score, 100);
    const under = buildSoloGameSession({ ...base, score: -2 });
    assert.equal(under.correct, 0);
    assert.equal(under.score, 0);
  });

  test('accepts every Games page game type', () => {
    for (const gameType of ['term-matching', 'grammar-quiz', 'pronunciation-drill']) {
      assert.equal(buildSoloGameSession({ ...base, gameType }).gameType, gameType);
    }
  });

  test('returns null when the input cannot describe a game', () => {
    const invalid = [
      { ...base, userId: undefined },
      { ...base, gameType: 'chess' },
      { ...base, totalQuestions: 0 },
      { ...base, totalQuestions: -4 },
      { ...base, totalQuestions: 2.5 },
      { ...base, totalQuestions: 'four' },
      { ...base, score: 'lots' },
    ];
    for (const input of invalid) {
      assert.equal(buildSoloGameSession(input), null, JSON.stringify(input));
    }
  });

  test('XP is never negative and defaults to 0', () => {
    assert.equal(buildSoloGameSession({ ...base, xpAwarded: -5 }).xpEarned, 0);
    assert.equal(buildSoloGameSession({ ...base, xpAwarded: undefined }).xpEarned, 0);
  });

  test('completedAt defaults to now', () => {
    const before = Date.now();
    const row = buildSoloGameSession({ ...base, at: undefined });
    assert.ok(row.completedAt.getTime() >= before && row.completedAt.getTime() <= Date.now());
  });
});
