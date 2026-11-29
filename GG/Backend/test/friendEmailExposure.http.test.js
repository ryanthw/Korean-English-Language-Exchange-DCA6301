// HTTP tests for task 079 (D6KELE-123): friend requests and the friend lists never return the other
// user's email (docs/security.md → "Email is never public"). The users register through the API and
// run only when DB_HOST is set (as in CI); their friend rows and accounts are deleted in `after`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-only-session-secret';
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { getProfileCustomizationOptions } = await import('../src/Service/profileValidation.js');

const hasDb = Boolean(process.env.DB_HOST);
const cfg = getProfileCustomizationOptions();
let server;
let baseUrl;

before(async () => {
  const session = (await import('express-session')).default;
  server = createApp({ sessionStore: new session.MemoryStore() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});

const callApi = (method, path, { cookie, body } = {}) =>
  fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

const cookieFrom = (res) => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
  return raw ? raw.split(';')[0] : null;
};

describe('friend endpoints hide email with MySQL', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `${Date.now()}-${process.pid}`;
  const users = {};

  /** No key containing "email" and no user's address anywhere in the body. */
  const assertNoEmail = (body, where) => {
    const text = JSON.stringify(body);
    assert.ok(!/email/i.test(text), `${where}: no email key (${text.slice(0, 200)})`);
    for (const u of Object.values(users)) assert.ok(!text.includes(u.email), `${where}: no address of ${u.email}`);
  };

  before(async () => {
    for (const label of ['A', 'B', 'C']) {
      const email = `friend-email-${label}-${stamp}@example.test`;
      const reg = await callApi('POST', '/api/v1/register', {
        body: { firstName: `FrMail${label}`, lastName: 'Test', email, password: 'Test-password-1' },
      });
      const body = await reg.json();
      assert.equal(body.errorCode, 0, body.message);
      users[label] = { id: body.id, cookie: cookieFrom(reg), email };
      const prof = await callApi('POST', '/api/v1/create-profile', {
        cookie: users[label].cookie,
        body: {
          id: body.id, native_language: 'Korean', target_language: 'English', target_language_proficiency: 'Beginner',
          age: 25, gender: 'Other', profession: 'Student', default_time_zone: 'UTC', visibility: 'Show',
          learning_goal: cfg.learningGoals[0], communication_style: cfg.communicationStyles[0], commitment_level: 3,
        },
      });
      assert.equal((await prof.json()).errorCode, 0);
    }
    const send = (from, to) => callApi('POST', '/api/v1/addTrueFriend', {
      cookie: users[from].cookie, body: { userId1: users[from].id, userId2: users[to].id },
    });
    // A → B stays pending; A → C is accepted, so C is A's friend.
    assert.equal((await send('A', 'B')).status, 201);
    assert.equal((await send('A', 'C')).status, 201);
    const request = await db.FriendRequest.findOne({ where: { requesterId: users.A.id, recipientId: users.C.id } });
    const accepted = await callApi('PUT', `/api/v1/friendRequests/${request.id}/accept`, {
      cookie: users.C.cookie, body: { userId: users.C.id },
    });
    assert.equal(accepted.status, 200);
  });

  after(async () => {
    const ids = Object.values(users).map((u) => u.id);
    if (ids.length) {
      await db.sequelize.query(
        'DELETE FROM FriendRequest WHERE pairUser1Id IN (:ids) AND pairUser2Id IN (:ids)', { replacements: { ids } });
      await db.sequelize.query(
        'DELETE FROM FriendsModel WHERE user1_ID IN (:ids) AND user2_ID IN (:ids)', { replacements: { ids } });
    }
    for (const u of Object.values(users)) {
      await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie: u.cookie });
    }
  });

  test('incoming and outgoing friend requests carry the name but no email', async () => {
    const incoming = await callApi('GET', `/api/v1/friendRequests/${users.B.id}`, { cookie: users.B.cookie });
    assert.equal(incoming.status, 200);
    const inBody = await incoming.json();
    assert.equal(inBody.incoming.find((r) => r.requesterId === users.A.id)?.requesterFirstName, 'FrMailA');
    assertNoEmail(inBody, 'B incoming');

    const outgoing = await callApi('GET', `/api/v1/friendRequests/${users.A.id}`, { cookie: users.A.cookie });
    assert.equal(outgoing.status, 200);
    const outBody = await outgoing.json();
    assert.equal(outBody.outgoing.find((r) => r.recipientId === users.B.id)?.recipientFirstName, 'FrMailB');
    assertNoEmail(outBody, 'A outgoing');
  });

  test('the friends list carries the name but no email', async () => {
    const res = await callApi('GET', `/api/v1/friends/${users.A.id}`, { cookie: users.A.cookie });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.friendsList.find((f) => f.id === users.C.id)?.firstName, 'FrMailC');
    assertNoEmail(body, 'A friends');
  });

  test('the challenge opponent list carries the label but no email', async () => {
    const res = await callApi('GET', `/api/challenges/friends/${users.A.id}`, { cookie: users.A.cookie });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.friends.find((f) => f.id === users.C.id)?.label, 'FrMailC Test');
    assertNoEmail(body, 'A challenge friends');
  });
});
