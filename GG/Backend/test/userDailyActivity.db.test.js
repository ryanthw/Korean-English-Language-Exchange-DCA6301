// DB tests for the UserDailyActivity table (migration 25, task 003).
// Run only when DB_HOST is set (CI, or a local Docker DB after `npm run migrate`).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('UserDailyActivity table', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  const createdUserIds = [];

  const createUser = async () => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'DailyActivity',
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

  test('has the composite primary key and zero defaults', async () => {
    const user = await createUser();
    const row = await db.UserDailyActivity.create({ userId: user.id, activityDate: '2026-10-22' });
    const fetched = await db.UserDailyActivity.findOne({ where: { userId: user.id, activityDate: '2026-10-22' } });
    assert.equal(fetched.gamesCompleted, 0);
    assert.equal(fetched.xpEarned, 0);
    assert.equal(fetched.callsCompleted, 0);
    assert.ok(row);

    // Same user + date again violates the primary key; another date is fine.
    await assert.rejects(db.UserDailyActivity.create({ userId: user.id, activityDate: '2026-10-22' }));
    await db.UserDailyActivity.create({ userId: user.id, activityDate: '2026-10-23' });
    assert.equal(await db.UserDailyActivity.count({ where: { userId: user.id } }), 2);
  });

  test('deleting the user removes their rows (ON DELETE CASCADE)', async () => {
    const user = await createUser();
    await db.UserDailyActivity.create({ userId: user.id, activityDate: '2026-10-22', gamesCompleted: 3 });
    await db.UserAccount.destroy({ where: { id: user.id } });
    assert.equal(await db.UserDailyActivity.count({ where: { userId: user.id } }), 0);
  });

  test('rejects rows for a user that does not exist (FK)', async () => {
    await assert.rejects(db.UserDailyActivity.create({ userId: 2147483000, activityDate: '2026-10-22' }));
  });
});
