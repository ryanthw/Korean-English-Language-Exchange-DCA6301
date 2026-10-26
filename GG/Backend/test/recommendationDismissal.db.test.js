// DB tests for the RecommendationDismissal table (migration 26, task 005).
// Run only when DB_HOST is set (CI, or a local Docker DB after `npm run migrate`).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('RecommendationDismissal table', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  const createdUserIds = [];
  const until = new Date('2026-10-26T12:00:00Z');

  const createUser = async () => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'Dismissal',
    });
    createdUserIds.push(user.id);
    return user;
  };

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
  });

  after(async () => {
    if (!db) return;
    if (createdUserIds.length) await db.UserAccount.destroy({ where: { id: createdUserIds } });
    await db.sequelize.close().catch(() => {});
  });

  test('has the composite primary key (userId, recKey)', async () => {
    const user = await createUser();
    await db.RecommendationDismissal.create({ userId: user.id, recKey: 'say-hi:31', dismissedUntil: until });
    await assert.rejects(db.RecommendationDismissal.create({ userId: user.id, recKey: 'say-hi:31', dismissedUntil: until }));
    await db.RecommendationDismissal.create({ userId: user.id, recKey: 'play-today', dismissedUntil: until });
    assert.equal(await db.RecommendationDismissal.count({ where: { userId: user.id } }), 2);
  });

  test('stores a 100-character key and keeps utf8mb4', async () => {
    const user = await createUser();
    const key = `quest:${'한'.repeat(94)}`;
    await db.RecommendationDismissal.create({ userId: user.id, recKey: key, dismissedUntil: until });
    const row = await db.RecommendationDismissal.findOne({ where: { userId: user.id }, raw: true });
    assert.equal(row.recKey, key);
  });

  test('deleting the user removes their rows (ON DELETE CASCADE)', async () => {
    const user = await createUser();
    await db.RecommendationDismissal.create({ userId: user.id, recKey: 'streak', dismissedUntil: until });
    await db.UserAccount.destroy({ where: { id: user.id } });
    assert.equal(await db.RecommendationDismissal.count({ where: { userId: user.id } }), 0);
  });
});
