// DB tests for getLearningProgress / getTrends (task 003, step 5). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('progressService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let getLearningProgress;
  let getTrends;
  let alice;
  let bob;
  const at = new Date('2026-10-22T16:00:00Z'); // 12:00 in New York

  const createUser = async (fields) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'Progress',
      ...fields,
    });
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', 'America/New_York'] }
    );
    return user;
  };

  const game = (userId, gameType, score, correct, completedAt, status = 'completed') => ({
    userId, gameType, score, correct, total: 10, xpEarned: 10, status, completedAt,
  });

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ getLearningProgress, getTrends } = await import('../src/Service/progressService.js'));

    alice = await createUser({ xp: 240, level: 3, gameStats: JSON.stringify({ games_played: 42 }) });
    bob = await createUser({ xp: 999, level: 7, gameStats: JSON.stringify({ games_played: 500 }) });

    await db.GameSession.bulkCreate([
      game(alice.id, 'term-matching', 80, 8, at),
      game(alice.id, 'term-matching', 50, 5, at),
      game(alice.id, 'pronunciation-drill', 70, 7, at),
      game(alice.id, 'pronunciation-drill', 85, 8, at),
      game(alice.id, 'term-matching', 100, 10, null, 'in_progress'), // not completed: ignored
      game(bob.id, 'term-matching', 100, 10, at),
      game(bob.id, 'pronunciation-drill', 10, 1, at),
    ]);
    await db.UserDailyActivity.bulkCreate([
      { userId: alice.id, activityDate: '2026-10-22', xpEarned: 40, gamesCompleted: 2, chatMessages: 9 },
      { userId: alice.id, activityDate: '2026-10-20', xpEarned: 15, gamesCompleted: 1 },
      { userId: alice.id, activityDate: '2026-09-01', xpEarned: 99, gamesCompleted: 3 }, // outside 30d
      { userId: bob.id, activityDate: '2026-10-22', xpEarned: 500, gamesCompleted: 20 },
    ]);
  });

  after(async () => {
    if (!db) return;
    const ids = [alice?.id, bob?.id].filter(Boolean);
    if (ids.length) {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] });
      await db.UserAccount.destroy({ where: { id: ids } }); // cascades to GameSession, UserDailyActivity
    }
    await db.sequelize.close().catch(() => {});
  });

  test('learning stats match the seeded rows and ignore other users', async () => {
    assert.deepEqual(await getLearningProgress(alice.id), {
      wordsLearned: 13, // 8 + 5 correct in completed term-matching games
      gamesPlayed: 42,
      xp: 240,
      level: 3,
      xpIntoLevel: 240,
      xpPerLevel: 1500,
      avgPronunciationScore: 78, // (70 + 85) / 2 = 77.5
    });
  });

  test('a user with no games gets the zero shape', async () => {
    const fresh = await createUser({});
    try {
      const learning = await getLearningProgress(fresh.id);
      assert.equal(learning.wordsLearned, 0);
      assert.equal(learning.gamesPlayed, 0);
      assert.equal(learning.avgPronunciationScore, null);
      assert.equal(learning.xpPerLevel, 500);
    } finally {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id = ?', { replacements: [fresh.id] });
      await db.UserAccount.destroy({ where: { id: fresh.id } });
    }
  });

  test('7d trends use the user’s local today and only their rows', async () => {
    const trends = await getTrends(alice.id, '7d', { at });
    assert.equal(trends.points.length, 7);
    assert.equal(trends.points.at(-1).date, '2026-10-22');
    assert.deepEqual(trends.points.at(-1), { date: '2026-10-22', xpEarned: 40, activities: 3 }); // 2 games + chat
    assert.deepEqual(trends.points.at(-3), { date: '2026-10-20', xpEarned: 15, activities: 1 });
    const totalXp = trends.points.reduce((sum, p) => sum + p.xpEarned, 0);
    assert.equal(totalXp, 55); // Bob's 500 never appears
  });

  test('30d excludes older rows; all includes them in weekly buckets', async () => {
    const month = await getTrends(alice.id, '30d', { at });
    assert.equal(month.points.reduce((s, p) => s + p.xpEarned, 0), 55);

    const all = await getTrends(alice.id, 'all', { at });
    assert.equal(all.bucket, 'week');
    assert.equal(all.points[0].date, '2026-08-31'); // Monday of the Sep 1 week
    assert.equal(all.points.reduce((s, p) => s + p.xpEarned, 0), 154);
  });

  test('a row dated after the user’s local today still shows up as today', async () => {
    // 16:00 UTC is still Oct 22 in New York, but a Seoul-era row may already say Oct 23.
    const mover = await createUser({});
    try {
      await db.UserDailyActivity.create({ userId: mover.id, activityDate: '2026-10-23', xpEarned: 30, gamesCompleted: 1 });
      const week = await getTrends(mover.id, '7d', { at });
      assert.deepEqual(week.points.at(-1), { date: '2026-10-22', xpEarned: 30, activities: 1 });
    } finally {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id = ?', { replacements: [mover.id] });
      await db.UserAccount.destroy({ where: { id: mover.id } });
    }
  });
});
