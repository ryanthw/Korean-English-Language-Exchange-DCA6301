// DB tests for locking today's UserDailyActivity row (task 031, PR #38 review R1).
// Two transactions, in a fixed order, for a user's first activity of the day. Runs only when
// DB_HOST is set (docs/development.md → Writing tests).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('locking today\'s activity row', { skip: !hasDb }, () => {
  let db;
  let lockTodayActivity;
  let user;

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ lockTodayActivity } = await import('../src/Service/tutorService.js'));
    user = await db.UserAccount.create({
      email: `test+tutor-lock-${crypto.randomUUID()}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Lock',
    });
  });

  after(async () => {
    if (user) await db.UserAccount.destroy({ where: { id: user.id } });
    await db.sequelize.close().catch(() => {});
  });

  const addXp = (activityDate, transaction) => db.sequelize.query(
    'INSERT INTO UserDailyActivity (userId, activityDate, tutorXpEarned, createdAt, updatedAt) VALUES (?, ?, 2, NOW(), NOW()) ' +
    'ON DUPLICATE KEY UPDATE tutorXpEarned = tutorXpEarned + 2',
    { replacements: [user.id, activityDate], transaction },
  );

  it('the old pattern (locking read of a missing row, then insert) deadlocks', async () => {
    const activityDate = '2026-01-01';
    const read = (transaction) => db.UserDailyActivity.findOne({
      where: { userId: user.id, activityDate }, transaction, lock: transaction.LOCK.UPDATE,
    });
    const first = await db.sequelize.transaction();
    const second = await db.sequelize.transaction();
    try {
      assert.equal(await read(first), null);
      assert.equal(await read(second), null, 'gap locks don\'t block each other');
      const firstInsert = addXp(activityDate, first).then(() => 'ok', (err) => err);
      await wait(300); // let the first insert start waiting on the second's gap lock
      const secondInsert = addXp(activityDate, second).then(() => 'ok', (err) => err);
      const results = await Promise.all([firstInsert, secondInsert]);
      const deadlocks = results.filter((r) => r instanceof Error && /deadlock/i.test(r.message));
      assert.equal(deadlocks.length, 1, `expected one deadlock, got ${results.map(String).join(' | ')}`);
    } finally {
      await first.rollback().catch(() => {});
      await second.rollback().catch(() => {});
    }
  });

  it('lockTodayActivity queues the second transaction on the account row, so both commit', async () => {
    const activityDate = '2026-01-02';
    const first = await db.sequelize.transaction();
    const second = await db.sequelize.transaction();
    try {
      assert.equal(await lockTodayActivity(user.id, activityDate, first), 0);
      const secondLock = lockTodayActivity(user.id, activityDate, second); // waits for the first
      await wait(300);
      await addXp(activityDate, first);
      await first.commit();
      assert.equal(await secondLock, 2, 'the second sees the first one\'s XP');
      await addXp(activityDate, second);
      await second.commit();
    } catch (err) {
      await first.rollback().catch(() => {});
      await second.rollback().catch(() => {});
      throw err;
    }
    const row = await db.UserDailyActivity.findOne({ where: { userId: user.id, activityDate }, raw: true });
    assert.equal(row.tutorXpEarned, 4);
  });

  it('lockTodayActivity keeps an existing row as it is', async () => {
    const activityDate = '2026-01-03';
    await addXp(activityDate);
    const tutorXp = await db.sequelize.transaction((transaction) => lockTodayActivity(user.id, activityDate, transaction));
    assert.equal(tutorXp, 2);
    const row = await db.UserDailyActivity.findOne({ where: { userId: user.id, activityDate }, raw: true });
    assert.equal(row.tutorXpEarned, 2);
  });
});
