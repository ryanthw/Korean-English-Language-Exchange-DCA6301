// HTTP tests for GET /api/getUser/:userId (task 077, D6KELE-77): the owner gets their account row
// without the password, anyone else only PUBLIC_ACCOUNT_FIELDS (never the email), and another
// user's hidden profile is 404. The DB cases register their own users and run only when DB_HOST is
// set (as in CI); they delete those users in `after`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-only-session-secret';
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { getProfileCustomizationOptions } = await import('../src/Service/profileValidation.js');
const { PUBLIC_ACCOUNT_FIELDS } = await import('../src/Service/profilePrivacy.js');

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

test('getUser without a session → 401', async () => {
  const res = await callApi('GET', '/api/getUser/1');
  assert.equal(res.status, 401);
});

describe('getUser with MySQL', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `${Date.now()}-${process.pid}`;
  const users = {};

  const register = async (label) => {
    const email = `account-exposure-${label}-${stamp}@example.test`;
    const reg = await callApi('POST', '/api/v1/register', {
      body: { firstName: `Acct${label}`, lastName: `Last${label}`, email, password: 'Test-password-1' },
    });
    const regBody = await reg.json();
    assert.equal(regBody.errorCode, 0, regBody.message);
    users[label] = { id: regBody.id, cookie: cookieFrom(reg), email };
  };

  const createProfile = async (label, extra = {}) => {
    const res = await callApi('POST', '/api/v1/create-profile', {
      cookie: users[label].cookie,
      body: {
        id: users[label].id,
        native_language: 'Korean',
        target_language: 'English',
        target_language_proficiency: 'Beginner',
        age: 25,
        gender: 'Other',
        profession: 'Student',
        default_time_zone: 'Asia/Seoul',
        visibility: 'Show',
        learning_goal: cfg.learningGoals[0],
        communication_style: cfg.communicationStyles[0],
        commitment_level: 3,
        ...extra,
      },
    });
    assert.equal((await res.json()).errorCode, 0);
  };

  const read = (viewer, targetId) => callApi('GET', `/api/getUser/${targetId}`, { cookie: users[viewer].cookie });

  before(async () => {
    for (const label of ['A', 'B', 'C', 'D', 'E']) await register(label);
    await createProfile('A');
    await createProfile('B');
    await createProfile('C', { visibility: 'Hide' });
    await createProfile('D');
    // NULL visibility counts as Show (as in the Matchmaking Service). E has no UserProfile row at all.
    await pool.execute('UPDATE UserProfile SET visibility = NULL WHERE id = ?', [users.D.id]);
  });

  after(async () => {
    for (const u of Object.values(users)) {
      await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie: u.cookie });
    }
  });

  test('the owner gets their account row with the email and without the password', async () => {
    const res = await read('A', users.A.id);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.id, users.A.id);
    assert.equal(body.email, users.A.email);
    assert.equal(body.firstName, 'AcctA');
    assert.equal('password' in body, false);
    for (const f of ['xp', 'level', 'createdAt']) assert.ok(f in body, `${f} is in the owner's row`);
  });

  test('another user gets only the public fields: no email, no other columns', async () => {
    const res = await read('A', users.B.id);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(!text.includes(users.B.email), 'the email is nowhere in the response');
    const body = JSON.parse(text);
    assert.deepEqual(Object.keys(body).sort(), [...PUBLIC_ACCOUNT_FIELDS].sort());
    assert.equal(body.id, users.B.id);
    assert.equal(body.firstName, 'AcctB');
    assert.equal(body.lastName, 'LastB');
  });

  test("a Hide profile: 404 for others, the owner's full row for its owner", async () => {
    const other = await read('A', users.C.id);
    assert.equal(other.status, 404);
    assert.deepEqual(await other.json(), { message: 'User not found', code: 'NOT_FOUND' });
    const own = await read('C', users.C.id);
    assert.equal(own.status, 200);
    assert.equal((await own.json()).email, users.C.email);
  });

  test('NULL visibility and no profile row are readable by others (public fields only)', async () => {
    for (const label of ['D', 'E']) {
      const res = await read('A', users[label].id);
      assert.equal(res.status, 200, label);
      assert.deepEqual(Object.keys(await res.json()).sort(), [...PUBLIC_ACCOUNT_FIELDS].sort(), label);
    }
  });

  test('unknown id → 404; a non-numeric, zero, negative or fractional id → 400', async () => {
    assert.equal((await read('A', 2147483646)).status, 404);
    for (const bad of ['abc', '0', '-1', '1.5']) {
      const res = await read('A', bad);
      assert.equal(res.status, 400, bad);
      assert.equal((await res.json()).code, 'VALIDATION_ERROR', bad);
    }
  });

  test('a database failure is a 500 without the error text, and the server keeps answering', async (t) => {
    t.mock.method(db.UserAccount, 'findOne', async () => {
      throw new Error('secret connection detail');
    });
    const res = await read('A', users.B.id);
    assert.equal(res.status, 500);
    const text = await res.text();
    assert.ok(!text.includes('secret connection detail'));
    t.mock.restoreAll();
    assert.equal((await read('A', users.A.id)).status, 200);
  });
});
