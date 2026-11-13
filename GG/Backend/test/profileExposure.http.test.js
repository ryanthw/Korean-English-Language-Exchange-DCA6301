// HTTP tests for GET /api/v1/getUserProfile/:userId (task 044, D6KELE-73): the owner gets the
// whole row, anyone else only the public fields, and a Hide profile is not readable by others.
// The DB cases register their own users and run only when DB_HOST is set (as in CI); they delete
// those users in `after`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-only-session-secret';
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { getProfileCustomizationOptions } = await import('../src/Service/profileValidation.js');
const { PUBLIC_PROFILE_FIELDS } = await import('../src/Service/profilePrivacy.js');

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

test('getUserProfile without a session → 401', async () => {
  const res = await callApi('GET', '/api/v1/getUserProfile/1');
  assert.equal(res.status, 401);
});

describe('getUserProfile with MySQL', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `${Date.now()}-${process.pid}`;
  const users = {};

  const registerWithProfile = async (label, extra = {}) => {
    const reg = await callApi('POST', '/api/v1/register', {
      body: { firstName: `Expo${label}`, lastName: 'Test', email: `profile-exposure-${label}-${stamp}@example.test`, password: 'Test-password-1' },
    });
    const regBody = await reg.json();
    assert.equal(regBody.errorCode, 0, regBody.message);
    users[label] = { id: regBody.id, cookie: cookieFrom(reg) };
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

  const read = (viewer, targetId) =>
    callApi('GET', `/api/v1/getUserProfile/${targetId}`, { cookie: users[viewer].cookie });

  before(async () => {
    await registerWithProfile('A');
    await registerWithProfile('B', { preferred_partner_gender: 'Female' });
    await registerWithProfile('C', { visibility: 'Hide' });
    await registerWithProfile('D');
    // NULL visibility counts as Show (as in the Matchmaking Service).
    await pool.execute('UPDATE UserProfile SET visibility = NULL WHERE id = ?', [users.D.id]);
  });

  after(async () => {
    for (const u of Object.values(users)) {
      await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie: u.cookie });
    }
  });

  test('the owner gets the whole row, private fields included', async () => {
    const res = await read('B', users.B.id);
    assert.equal(res.status, 200);
    const { data } = await res.json();
    assert.equal(data.preferred_partner_gender, 'Female');
    for (const f of ['visibility', 'learning_goal', 'communication_style', 'commitment_level', 'default_time_zone']) {
      assert.ok(f in data, `${f} is in the owner's row`);
    }
  });

  test('another user gets exactly the public fields', async () => {
    const res = await read('A', users.B.id);
    assert.equal(res.status, 200);
    const { data } = await res.json();
    assert.deepEqual(Object.keys(data).sort(), [...PUBLIC_PROFILE_FIELDS].sort());
    assert.equal(data.native_language, 'Korean');
  });

  test('a Hide profile: 404 for others, 200 for its owner', async () => {
    assert.equal((await read('A', users.C.id)).status, 404);
    const own = await read('C', users.C.id);
    assert.equal(own.status, 200);
    assert.equal((await own.json()).data.visibility, 'Hide');
  });

  test('a profile with NULL visibility is readable by others', async () => {
    const res = await read('A', users.D.id);
    assert.equal(res.status, 200);
  });

  test('unknown id → 404, non-numeric id → 400', async () => {
    assert.equal((await read('A', 2147483646)).status, 404);
    assert.equal((await read('A', 'abc')).status, 400);
  });
});
