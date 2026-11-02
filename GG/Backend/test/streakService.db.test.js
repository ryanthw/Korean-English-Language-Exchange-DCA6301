// DB tests for getStreak (task 021, AC1, AC2). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('streakService.getStreak', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let getStreak;
  const users = [];
  // 2026-10-30 21:00 in New York (EDT), already 2026-10-31 01:00 UTC.
  const at = new Date('2026-10-31T01:00:00Z');

  const createUser = async (timeZone = 'America/New_York') => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Streak',
      lastName: 'Test',
    });
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', timeZone] }
    );
    users.push(user);
    return user;
  };

  const rows = (userId, list) =>
    db.UserDailyActivity.bulkCreate(list.map(([activityDate, counters]) => ({ userId, activityDate, ...counters })));

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ getStreak } = await import('../src/Service/streakService.js'));
  });

  after(async () => {
    if (!db) return;
    const ids = users.map((u) => u.id);
    if (ids.length) {
      // UserProfile's FK doesn't cascade (v5 import), so it goes first.
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] });
      await db.UserAccount.destroy({ where: { id: ids } }); // cascades to UserDailyActivity
    }
    await db.sequelize.close().catch(() => {});
  });

  test('3 practice days ending on the local today (New York, past UTC midnight) → 3, practiced today', async () => {
    const user = await createUser();
    await rows(user.id, [
      ['2026-10-28', { gamesCompleted: 1 }],
      ['2026-10-29', { chatMessages: 4 }],
      ['2026-10-30', { callsCompleted: 1 }],
    ]);
    assert.deepEqual(await getStreak(user.id, { at }), { days: 3, practicedToday: true });
  });

  test('ending yesterday → 3, not practiced today; an XP-only day is not practice', async () => {
    const user = await createUser();
    await rows(user.id, [
      ['2026-10-27', { gamesCompleted: 2 }],
      ['2026-10-28', { tutorMessages: 1 }],
      ['2026-10-29', { tutorSessions: 1 }],
      ['2026-10-30', { xpEarned: 100 }], // a bonus with no practice of its own
    ]);
    assert.deepEqual(await getStreak(user.id, { at }), { days: 3, practicedToday: false });
  });

  test('last practice 2 days ago → 0', async () => {
    const user = await createUser();
    await rows(user.id, [['2026-10-28', { gamesCompleted: 1 }]]);
    assert.deepEqual(await getStreak(user.id, { at }), { days: 0, practicedToday: false });
  });

  test("another user's rows never count", async () => {
    const user = await createUser();
    const other = await createUser();
    await rows(other.id, [
      ['2026-10-29', { gamesCompleted: 1 }],
      ['2026-10-30', { gamesCompleted: 1 }],
    ]);
    assert.deepEqual(await getStreak(user.id, { at }), { days: 0, practicedToday: false });
  });

  test('Asia/Seoul uses its own date (already 10-31 there)', async () => {
    const user = await createUser('Asia/Seoul');
    await rows(user.id, [
      ['2026-10-30', { gamesCompleted: 1 }],
      ['2026-10-31', { chatMessages: 1 }],
    ]);
    assert.deepEqual(await getStreak(user.id, { at }), { days: 2, practicedToday: true });
  });

  test('a user without a profile or rows → the empty shape (UTC)', async () => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Streak',
      lastName: 'NoProfile',
    });
    users.push(user);
    assert.deepEqual(await getStreak(user.id, { at }), { days: 0, practicedToday: false });
  });
});
