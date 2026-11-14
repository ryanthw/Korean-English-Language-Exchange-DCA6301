// HTTP + DB test for task 039 (D6KELE-70, AC2): a friend request sent "now" through
// POST /api/v1/addTrueFriend (the legacy pool, createdAt = NOW()) appears in the recipient's
// Up next with createdAt within a few seconds of the real time, in the recipient's zone.
// getUpcoming reads it with Sequelize from a `raw: true` row. Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);

describe('Up next createdAt for a request sent through the pool (task 039)', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const store = new session.MemoryStore();
  let db;
  let pool;
  let server;
  let baseUrl;
  let cookieName;
  let getUpcoming;
  const created = [];

  const createUser = async (firstName, timeZone) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`, firstName, lastName: 'Tz039',
    });
    created.push(user.id);
    // A complete profile: friend requests need one.
    await db.sequelize.query(
      `INSERT INTO UserProfile (id, native_language, target_language, target_language_proficiency, age, gender, profession, default_time_zone, createdAt, updatedAt)
       VALUES (?, 'English', 'Korean', 'Beginner', 30, 'Other', 'Student', ?, NOW(), NOW())`,
      { replacements: [user.id, timeZone] }
    );
    return user;
  };

  /** Puts a session for `userId` straight into the store; returns its signed cookie. */
  const seedSession = async (userId) => {
    const sid = crypto.randomUUID();
    const sess = {
      cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: '/' },
      userId,
    };
    await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
    const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
    return `${cookieName}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
  };

  before(async () => {
    const { createApp } = await import('../src/app.js');
    ({ SESSION_COOKIE_NAME: cookieName } = await import('../src/config/session.js'));
    ({ default: db } = await import('../src/models/index.js'));
    ({ pool } = await import('../src/config/connectDB.js'));
    ({ getUpcoming } = await import('../src/Service/upcomingService.js'));

    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (created.length) {
      await db.FriendRequest.destroy({ where: { [db.Sequelize.Op.or]: [{ requesterId: created }, { recipientId: created }] } });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } }); // cascades to ActivityEvent
    }
    await db?.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test('a request sent now shows as now, in America/New_York', async () => {
    const sender = await createUser('Sender', 'UTC');
    const recipient = await createUser('Recipient', 'America/New_York');

    const sentAt = Date.now();
    const res = await fetch(`${baseUrl}/api/v1/addTrueFriend`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: await seedSession(sender.id) },
      body: JSON.stringify({ userId1: sender.id, userId2: recipient.id }),
    });
    assert.equal(res.status, 201);

    const { pending } = await getUpcoming(recipient.id);
    const item = pending.items.find((i) => i.type === 'friendRequest' && i.from.id === sender.id);
    assert.ok(item, 'the request is in Up next');
    // In the viewer's zone: New York is UTC-5 in November, UTC-4 in summer.
    assert.match(item.createdAt, /-0[45]:00$/);
    const shownAt = new Date(item.createdAt).getTime();
    assert.ok(Math.abs(shownAt - sentAt) < 5000, `createdAt ${item.createdAt} is ${Math.round((shownAt - sentAt) / 60000)} min from the real time`);
  });
});
