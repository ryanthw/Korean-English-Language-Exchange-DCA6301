// HTTP tests for POST /api/v1/meetings/:meetingId/connected (task 030, D6KELE-59).
// The 401 case needs no database; the rest run only when DB_HOST is set.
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

const store = new session.MemoryStore();
let server;
let baseUrl;

before(async () => {
  server = createApp({ sessionStore: store }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

const users = [];
const meetings = [];

after(async () => {
  server?.close();
  if (hasDb) {
    if (meetings.length) await db.Meeting.destroy({ where: { id: meetings } });
    if (users.length) {
      await db.MeetingCallActivity.destroy({ where: { userId: users } });
      await db.UserDailyActivity.destroy({ where: { userId: users } });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [users] });
      await db.UserAccount.destroy({ where: { id: users } });
    }
  }
  await db.sequelize.close().catch(() => {});
  await pool?.end?.().catch(() => {});
});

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

const report = (meetingId, cookie, { body, query = '' } = {}) =>
  fetch(`${baseUrl}/api/v1/meetings/${meetingId}/connected${query}`, {
    method: 'POST',
    headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

test('unauthenticated report is refused with 401', async () => {
  const res = await report(1, null);
  assert.equal(res.status, 401);
});

describe('meeting connected writer', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const createUser = async (label, timeZone) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `Meet${label}`,
      lastName: 'Test',
    });
    users.push(user.id);
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', timeZone] }
    );
    return user;
  };

  const createMeeting = async (a, b) => {
    const m = await db.Meeting.create({
      user1_id: a.id, user2_id: b.id, day_of_week: 'Monday', start_time: '10:00:00', end_time: '11:00:00',
    });
    meetings.push(m.id);
    return m;
  };

  const calls = async (userId, timeZone = 'UTC') => {
    const row = await db.UserDailyActivity.findOne({
      where: { userId, activityDate: localDateFor(new Date(), timeZone) },
      raw: true,
    });
    return row ? row.callsCompleted : null;
  };

  test("a participant's report adds 1 in their own zone; the partner's row is untouched", async () => {
    const a = await createUser('A', 'Asia/Seoul');
    const b = await createUser('B', 'America/New_York');
    const m = await createMeeting(a, b);

    assert.equal((await report(m.id, await seedSession(a.id))).status, 204);
    assert.equal(await calls(a.id, 'Asia/Seoul'), 1);
    assert.equal(await calls(b.id, 'America/New_York'), null);

    assert.equal((await report(m.id, await seedSession(b.id))).status, 204);
    assert.equal(await calls(b.id, 'America/New_York'), 1);
  });

  test('a second report the same day changes nothing; another meeting counts separately', async () => {
    const a = await createUser('Dup', 'UTC');
    const b = await createUser('DupP', 'UTC');
    const m1 = await createMeeting(a, b);
    const m2 = await createMeeting(a, b);
    const cookie = await seedSession(a.id);

    assert.equal((await report(m1.id, cookie)).status, 204);
    assert.equal((await report(m1.id, cookie)).status, 204);
    assert.equal(await calls(a.id), 1);
    assert.equal((await report(m2.id, cookie)).status, 204);
    assert.equal(await calls(a.id), 2);
  });

  test('a non-participant gets 403 and nothing is recorded; unknown and invalid ids are refused', async () => {
    const a = await createUser('In', 'UTC');
    const b = await createUser('InP', 'UTC');
    const outsider = await createUser('Out', 'UTC');
    const m = await createMeeting(a, b);
    const cookie = await seedSession(outsider.id);

    assert.equal((await report(m.id, cookie)).status, 403);
    assert.equal(await calls(outsider.id), null);
    assert.equal(await db.MeetingCallActivity.count({ where: { userId: outsider.id } }), 0);
    assert.equal((await report(999999999, cookie)).status, 404);
    assert.equal((await report('abc', cookie)).status, 400);
  });

  test("another user's id in the body or query is never used", async () => {
    const a = await createUser('Self', 'UTC');
    const b = await createUser('SelfP', 'UTC');
    const m = await createMeeting(a, b);

    const res = await report(m.id, await seedSession(a.id), { body: { userId: b.id }, query: `?userId=${b.id}` });
    assert.equal(res.status, 204);
    assert.equal(await calls(a.id), 1);
    assert.equal(await calls(b.id), null);
  });

  test('a recording failure never fails the request and leaves no dedupe row', async (t) => {
    const a = await createUser('Fail', 'UTC');
    const b = await createUser('FailP', 'UTC');
    const m = await createMeeting(a, b);
    t.mock.method(db.UserProfile, 'findByPk', async () => {
      throw new Error('simulated DB failure');
    });
    t.mock.method(console, 'error', () => {});

    assert.equal((await report(m.id, await seedSession(a.id))).status, 204);
    assert.equal(await calls(a.id), null);
    assert.equal(await db.MeetingCallActivity.count({ where: { userId: a.id } }), 0);
    assert.ok(console.error.mock.calls.some((c) => String(c.arguments[0]).includes('Failed to record meeting call')));
  });
});
