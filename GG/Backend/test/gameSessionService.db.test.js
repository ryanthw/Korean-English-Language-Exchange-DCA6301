// DB tests for saving Games page results as GameSession rows (task 003, step 3).
// Run only when DB_HOST is set. The HTTP-level test of POST /api/games/submit
// follows once task 001a's createApp() is on main.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('saveSoloGameSession', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let saveSoloGameSession;
  let user;

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ saveSoloGameSession } = await import('../src/Service/gameSessionService.js'));
    user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'GameSession',
    });
  });

  after(async () => {
    if (!db) return;
    if (user) await db.UserAccount.destroy({ where: { id: user.id } }); // cascades to GameSession
    await db.sequelize.close().catch(() => {});
  });

  test('a finished solo game creates exactly one completed row for that user', async () => {
    const saved = await saveSoloGameSession({
      userId: user.id,
      gameType: 'pronunciation-drill',
      score: 4,
      totalQuestions: 5,
      xpAwarded: 50,
    });
    assert.ok(saved);

    const rows = await db.GameSession.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'completed');
    assert.equal(rows[0].gameType, 'pronunciation-drill');
    assert.equal(rows[0].score, 80);
    assert.equal(rows[0].correct, 4);
    assert.equal(rows[0].total, 5);
    assert.equal(rows[0].xpEarned, 50);
    assert.equal(rows[0].difficulty, 'Beginner');
    assert.ok(rows[0].completedAt);
  });

  test('invalid input saves nothing and does not throw', async () => {
    assert.equal(await saveSoloGameSession({ userId: user.id, gameType: 'chess', score: 1, totalQuestions: 2 }), null);
    assert.equal(await db.GameSession.count({ where: { userId: user.id } }), 1);
  });

  test('a DB error is swallowed (the submit must still succeed)', async () => {
    const result = await saveSoloGameSession({
      userId: 2147483000, // no such user: the FK rejects the insert
      gameType: 'grammar-quiz',
      score: 1,
      totalQuestions: 2,
      xpAwarded: 10,
    });
    assert.equal(result, null);
  });
});
