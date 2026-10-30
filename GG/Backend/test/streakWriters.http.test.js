// HTTP tests for the chat and call activity writers (task 021, AC3, AC4). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { localDateFor } = await import('../src/Service/localDate.js');

describe('chat and call activity writers', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const store = new session.MemoryStore();
  const users = [];
  const chats = [];
  const invites = [];
  let server;
  let baseUrl;
  // VideoCallInvite has no migration yet; the server creates it with sync() at startup
  // (development.md → Known issues). Create it here the same way if this DB doesn't have it.
  let createdInviteTable = false;

  /** Puts a session for `userId` straight into the store; returns its signed cookie. */
  const seedSession = async (userId) => {
    const sid = crypto.randomUUID();
    const sess = {
      cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: '/' },
      userId,
    };
    await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
    const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
  };

  const post = (path, cookie, body) =>
    fetch(baseUrl + path, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  const createUser = async (label, timeZone) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `Writer${label}`,
      lastName: 'Test',
    });
    users.push(user.id);
    if (timeZone) {
      await db.sequelize.query(
        'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
        { replacements: [user.id, 'Student', timeZone] }
      );
    }
    return user;
  };

  /** That user's counters for their local today (null if no row). */
  const todayRow = async (userId, timeZone = 'UTC') => {
    const row = await db.UserDailyActivity.findOne({
      where: { userId, activityDate: localDateFor(new Date(), timeZone) },
      raw: true,
    });
    return row ? { chatMessages: row.chatMessages, callsCompleted: row.callsCompleted } : null;
  };

  const createChat = async (a, b) => {
    const chat = await db.ChatModel.create({ senderId: String(a.id), receiverId: String(b.id) });
    chats.push(chat.id);
    return chat;
  };

  const createInvite = async (caller, callee) => {
    const invite = await db.VideoCallInvite.create({ callerId: caller.id, calleeId: callee.id, channelId: `direct-${crypto.randomUUID()}` });
    invites.push(invite.id);
    return invite;
  };

  before(async () => {
    const [tables] = await db.sequelize.query("SHOW TABLES LIKE 'VideoCallInvite'");
    if (tables.length === 0) {
      await db.VideoCallInvite.sync();
      createdInviteTable = true;
    }
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (chats.length) {
      // The v5 import's FKs don't cascade, so messages go first.
      await db.MessageModel.destroy({ where: { chatId: chats } });
      await db.ChatModel.destroy({ where: { id: chats } });
    }
    if (invites.length) await db.VideoCallInvite.destroy({ where: { id: invites } });
    if (createdInviteTable) await db.VideoCallInvite.drop();
    if (users.length) {
      await db.UserDailyActivity.destroy({ where: { userId: users } });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [users] });
      await db.UserAccount.destroy({ where: { id: users } });
    }
    await db.sequelize.close().catch(() => {});
    await pool?.end?.().catch(() => {});
  });

  test("sending a message adds 1 to the sender's chatMessages for their local day, not the receiver's (AC3)", async () => {
    const a = await createUser('ChatA', 'Asia/Seoul');
    const b = await createUser('ChatB', 'America/New_York');
    const chat = await createChat(a, b);
    const cookie = await seedSession(a.id);

    for (const text of ['안녕하세요', 'How are you?']) {
      const res = await post('/api/v1/messages', cookie, { chatId: chat.id, senderId: a.id, text });
      assert.equal(res.status, 200);
    }
    assert.deepEqual(await todayRow(a.id, 'Asia/Seoul'), { chatMessages: 2, callsCompleted: 0 });
    assert.equal(await todayRow(b.id, 'America/New_York'), null);
  });

  test('a rejected message (not a participant) records nothing', async () => {
    const a = await createUser('OutsiderA', 'UTC');
    const b = await createUser('OutsiderB', 'UTC');
    const c = await createUser('OutsiderC', 'UTC');
    const chat = await createChat(b, c);
    const res = await post('/api/v1/messages', await seedSession(a.id), { chatId: chat.id, senderId: a.id, text: 'hi' });
    assert.equal(res.status, 403);
    assert.equal(await todayRow(a.id), null);
  });

  test("accepting a call adds 1 to both users' callsCompleted, each in their own zone (AC3)", async () => {
    const caller = await createUser('Caller', 'America/New_York');
    const callee = await createUser('Callee', 'Asia/Seoul');
    const invite = await createInvite(caller, callee);

    const res = await post(`/api/v1/call-invite/${invite.id}/accept`, await seedSession(callee.id), { userId: callee.id });
    assert.equal(res.status, 200);
    assert.deepEqual(await todayRow(caller.id, 'America/New_York'), { chatMessages: 0, callsCompleted: 1 });
    assert.deepEqual(await todayRow(callee.id, 'Asia/Seoul'), { chatMessages: 0, callsCompleted: 1 });

    // A second accept is refused (the invite is no longer ringing), so it can't count twice.
    const again = await post(`/api/v1/call-invite/${invite.id}/accept`, await seedSession(callee.id), { userId: callee.id });
    assert.equal(again.status, 400);
    assert.equal((await todayRow(callee.id, 'Asia/Seoul')).callsCompleted, 1);
  });

  test('declining or cancelling a call records nothing', async () => {
    const caller = await createUser('NoCaller', 'UTC');
    const callee = await createUser('NoCallee', 'UTC');
    const declined = await createInvite(caller, callee);
    const cancelled = await createInvite(caller, callee);

    assert.equal((await post(`/api/v1/call-invite/${declined.id}/decline`, await seedSession(callee.id), { userId: callee.id })).status, 200);
    assert.equal((await post(`/api/v1/call-invite/${cancelled.id}/cancel`, await seedSession(caller.id), { userId: caller.id })).status, 200);
    assert.equal(await todayRow(caller.id), null);
    assert.equal(await todayRow(callee.id), null);
  });

  test('a writer failure never fails the message or the call accept (AC4)', async (t) => {
    const a = await createUser('FailA', 'UTC');
    const b = await createUser('FailB', 'UTC');
    const chat = await createChat(a, b);
    const invite = await createInvite(a, b);
    // recordActivity's first step is the time-zone lookup; make it fail for this test only.
    // Neither route reads UserProfile itself, so only the writer is affected.
    t.mock.method(db.UserProfile, 'findByPk', async () => {
      throw new Error('simulated DB failure');
    });
    t.mock.method(console, 'error', () => {}); // recordActivity logs the failure; keep the test output clean

    const sent = await post('/api/v1/messages', await seedSession(a.id), { chatId: chat.id, senderId: a.id, text: 'still sent' });
    assert.equal(sent.status, 200);
    assert.equal(await db.MessageModel.count({ where: { chatId: chat.id } }), 1);

    const accepted = await post(`/api/v1/call-invite/${invite.id}/accept`, await seedSession(b.id), { userId: b.id });
    assert.equal(accepted.status, 200);
    assert.equal((await db.VideoCallInvite.findByPk(invite.id)).status, 'accepted');

    assert.equal(await db.UserDailyActivity.count({ where: { userId: [a.id, b.id] } }), 0);
    assert.ok(console.error.mock.calls.some((c) => String(c.arguments[0]).includes('Failed to record daily activity')));
  });
});
