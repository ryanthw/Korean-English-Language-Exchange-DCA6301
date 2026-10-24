// DB tests for recordActivity (task 003, step 4). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('recordActivity', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let recordActivity;
  const createdUserIds = [];

  const createUser = async (timeZone) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'Activity',
    });
    createdUserIds.push(user.id);
    if (timeZone) {
      await db.sequelize.query(
        'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
        { replacements: [user.id, 'Student', timeZone] }
      );
    }
    return user;
  };

  const rowsFor = (userId) =>
    db.UserDailyActivity.findAll({ where: { userId }, order: [['activityDate', 'ASC']], raw: true });

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ recordActivity } = await import('../src/Service/dailyActivityService.js'));
  });

  after(async () => {
    if (!db) return;
    if (createdUserIds.length) {
      // The live UserProfile FK has no ON DELETE CASCADE (see APIController.deleteUser), so delete it first.
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [createdUserIds] });
      await db.UserAccount.destroy({ where: { id: createdUserIds } }); // cascades to UserDailyActivity
    }
    await db.sequelize.close().catch(() => {});
  });

  test('the first write inserts the row, the next one adds to it', async () => {
    const user = await createUser();
    const at = new Date('2026-10-22T12:00:00Z');
    assert.equal(await recordActivity(user.id, { xpEarned: 40, gamesCompleted: 1 }, { at }), true);
    assert.equal(await recordActivity(user.id, { xpEarned: 25, gamesCompleted: 1 }, { at }), true);
    assert.equal(await recordActivity(user.id, { xpEarned: 10 }, { at }), true);

    const rows = await rowsFor(user.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].activityDate, '2026-10-22');
    assert.equal(rows[0].xpEarned, 75);
    assert.equal(rows[0].gamesCompleted, 2);
    assert.equal(rows[0].chatMessages, 0);
  });

  test('concurrent writes for the same day all count', async () => {
    const user = await createUser();
    const at = new Date('2026-10-22T12:00:00Z');
    const results = await Promise.all(
      Array.from({ length: 10 }, () => recordActivity(user.id, { xpEarned: 5, gamesCompleted: 1 }, { at }))
    );
    assert.ok(results.every(Boolean));
    const [row] = await rowsFor(user.id);
    assert.equal(row.gamesCompleted, 10);
    assert.equal(row.xpEarned, 50);
  });

  test('writes land on the user’s local date', async () => {
    const ny = await createUser('America/New_York');
    const seoul = await createUser('Asia/Seoul');
    // 03:30 UTC on Oct 22 is 23:30 on Oct 21 in New York and 12:30 on Oct 22 in Seoul.
    const at = new Date('2026-10-22T03:30:00Z');
    await recordActivity(ny.id, { gamesCompleted: 1 }, { at });
    await recordActivity(seoul.id, { gamesCompleted: 1 }, { at });
    assert.equal((await rowsFor(ny.id))[0].activityDate, '2026-10-21');
    assert.equal((await rowsFor(seoul.id))[0].activityDate, '2026-10-22');
  });

  test('a new local day starts a new row', async () => {
    const user = await createUser();
    await recordActivity(user.id, { gamesCompleted: 1 }, { at: new Date('2026-10-21T23:59:00Z') });
    await recordActivity(user.id, { gamesCompleted: 1 }, { at: new Date('2026-10-22T00:01:00Z') });
    assert.deepEqual((await rowsFor(user.id)).map((r) => r.activityDate), ['2026-10-21', '2026-10-22']);
  });

  test('a DB error (unknown user) returns false instead of throwing', async () => {
    assert.equal(await recordActivity(2147483000, { gamesCompleted: 1 }), false);
  });

  test('inside a transaction, the write commits or rolls back with the caller', async () => {
    const user = await createUser();
    const at = new Date('2026-10-22T12:00:00Z');
    await db.sequelize.transaction((transaction) => recordActivity(user.id, { gamesCompleted: 1 }, { at, transaction }));
    await assert.rejects(
      db.sequelize.transaction(async (transaction) => {
        await recordActivity(user.id, { gamesCompleted: 1 }, { at, transaction });
        await recordActivity(2147483000, { gamesCompleted: 1 }, { at, transaction }); // FK error
      })
    );
    const [row] = await rowsFor(user.id);
    assert.equal(row.gamesCompleted, 1);
  });
});
