// HTTP tests against the real MySQL session store (connect-session-sequelize), as in
// production. auth.http.test.js uses MemoryStore; this file covers what only the real
// store does: the Session.userId column, delete-user ending every session, the loggedIn
// flag, and chat membership checks. Runs only when DB_HOST is set, as in CI.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-only-session-secret';
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME, createSessionStore } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');

const hasDb = Boolean(process.env.DB_HOST);

describe('with the MySQL session store', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `${Date.now()}-${process.pid}`;
  const password = 'Test-password-1';
  const users = {};
  let store;
  let server;
  let baseUrl;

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

  const login = async (label) => {
    const res = await callApi('POST', '/api/login', { body: { email: users[label].email, password } });
    assert.equal(res.status, 200);
    return cookieFrom(res);
  };

  const sessionRows = (userId) => db.Session.count({ where: { userId } });
  const loggedIn = async (userId) => Boolean((await db.UserAccount.findByPk(userId)).loggedIn);

  before(async () => {
    store = createSessionStore();
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    for (const label of ['A', 'B', 'C']) {
      const email = `auth-store-${label}-${stamp}@example.test`;
      const res = await callApi('POST', '/api/v1/register', {
        body: { firstName: `Store${label}`, lastName: 'User', email, password },
      });
      const body = await res.json();
      assert.equal(body.errorCode, 0, body.message);
      users[label] = { id: body.id, email, cookie: cookieFrom(res) };
    }
  });

  after(async () => {
    // Each remaining test user deletes their own account.
    for (const [label, u] of Object.entries(users)) {
      const cookie = await login(label).catch(() => null);
      if (cookie) await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie });
    }
    server.close();
    store.stopExpiringSessions();
    await db.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test('a login is stored in the Session table with its userId', async () => {
    const before = await sessionRows(users.A.id);
    const cookie = await login('A');
    assert.equal(await sessionRows(users.A.id), before + 1);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie })).status, 200);
  });

  test('logout ends only that session and sets only that user\'s loggedIn to false', async () => {
    const a = await login('A');
    const b = await login('B');
    assert.equal(await loggedIn(users.A.id), true);
    assert.equal(await loggedIn(users.B.id), true);

    assert.equal((await callApi('POST', '/api/logout', { cookie: a })).status, 200);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie: a })).status, 401);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie: b })).status, 200);
    assert.equal(await loggedIn(users.A.id), false);
    assert.equal(await loggedIn(users.B.id), true);
  });

  test('only the two participants can read or post in a chat', async () => {
    const a = await login('A');
    const c = await login('C');
    const created = await callApi('PUT', `/api/v1/createChat/${users.A.id}/${users.B.id}`, { cookie: a });
    assert.equal(created.status, 200);
    const chatId = (await created.json()).messageData.id;
    assert.ok(chatId);

    const own = await callApi('POST', '/api/v1/messages', { cookie: a, body: { chatId, senderId: users.A.id, text: 'hi' } });
    assert.equal(own.status, 200);
    assert.equal((await callApi('GET', `/api/v1/messages/${chatId}`, { cookie: a })).status, 200);

    // C sends their own senderId, so self() passes; the participant check must stop them.
    const post = await callApi('POST', '/api/v1/messages', { cookie: c, body: { chatId, senderId: users.C.id, text: 'hi' } });
    assert.equal(post.status, 403);
    assert.equal((await callApi('GET', `/api/v1/messages/${chatId}`, { cookie: c })).status, 403);
    assert.equal((await callApi('GET', `/Message/${chatId}`, { cookie: c })).status, 403);
  });

  test('deleting an account ends that user\'s sessions on every device', async () => {
    const laptop = await login('C');
    const phone = await login('C');
    assert.ok((await sessionRows(users.C.id)) >= 2);

    const res = await callApi('DELETE', `/api/v1/delete-user/${users.C.id}`, { cookie: laptop });
    assert.equal(res.status, 200);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie: laptop })).status, 401);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie: phone })).status, 401);
    assert.equal(await sessionRows(users.C.id), 0);
    delete users.C;
  });
});
