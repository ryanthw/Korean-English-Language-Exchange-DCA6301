// HTTP tests for UserProfile.preferred_partner_gender (task 027, D6KELE-26).
// The options case needs no database. The save and privacy cases register their own users
// and run only when DB_HOST is set (as in CI); they delete those users in `after`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;
// Imported after SESSION_SECRET is set (static imports would run first).
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { getProfileCustomizationOptions } = await import('../src/Service/profileValidation.js');

const hasDb = Boolean(process.env.DB_HOST);
const store = new session.MemoryStore();
const cfg = getProfileCustomizationOptions();
let server;
let baseUrl;

before(async () => {
  server = createApp({ sessionStore: store }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  // Open DB pools would keep the test process alive.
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

test('GET /api/v1/profile-customization-options returns the gender options from the config', async () => {
  const cookie = await seedSession(101);
  const res = await callApi('GET', '/api/v1/profile-customization-options', { cookie });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data.genderOptions, cfg.genderOptions);
});

const cookieFrom = (res) => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
  return raw ? raw.split(';')[0] : null;
};

describe('with MySQL: create, update and own read', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `${Date.now()}-${process.pid}`;
  const users = {};

  const register = async (label) => {
    const res = await callApi('POST', '/api/v1/register', {
      body: { firstName: `Pref${label}`, lastName: 'Test', email: `pref-gender-${label}-${stamp}@example.test`, password: 'Test-password-1' },
    });
    const body = await res.json();
    assert.equal(body.errorCode, 0, body.message);
    users[label] = { id: body.id, cookie: cookieFrom(res) };
  };

  /** A complete create-profile body for `label`, plus `extra`. */
  const profileBody = (label, extra = {}) => ({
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
  });

  const create = (label, extra) =>
    callApi('POST', '/api/v1/create-profile', { cookie: users[label].cookie, body: profileBody(label, extra) });
  const update = (label, extra) =>
    callApi('PUT', '/api/v1/update-profile', { cookie: users[label].cookie, body: { id: users[label].id, ...extra } });
  /** The caller's own profile read, as EditProfile/ViewProfile load it. */
  const ownProfile = async (label) => {
    const res = await callApi('GET', `/api/v1/getUserProfile/${users[label].id}`, { cookie: users[label].cookie });
    assert.equal(res.status, 200);
    return (await res.json()).data;
  };
  const storedValue = async (label) =>
    (await db.UserProfile.findByPk(users[label].id, { attributes: ['preferred_partner_gender'], raw: true }))
      .preferred_partner_gender;

  before(async () => {
    await register('A');
    await register('B');
  });

  after(async () => {
    for (const u of Object.values(users)) {
      await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie: u.cookie });
    }
  });

  test('create with a valid value saves it, and the own read returns it', async () => {
    const res = await create('A', { preferred_partner_gender: 'Female' });
    assert.equal((await res.json()).errorCode, 0);
    assert.equal(await storedValue('A'), 'Female');
    assert.equal((await ownProfile('A')).preferred_partner_gender, 'Female');
  });

  test('create with an invalid value → 400 and no profile is created', async () => {
    const res = await create('B', { preferred_partner_gender: 'Robot' });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.errorCode, 2);
    assert.deepEqual(body.validationErrors, ['preferred_partner_gender must be one of the allowed values']);
    assert.equal(await db.UserProfile.findByPk(users.B.id), null);
  });

  test('create without the field stores NULL', async () => {
    const res = await create('B');
    assert.equal((await res.json()).errorCode, 0);
    assert.equal(await storedValue('B'), null);
    assert.equal((await ownProfile('B')).preferred_partner_gender, null);
  });

  test('update without the field keeps the stored value', async () => {
    const res = await update('A', { bio: 'Updated bio' });
    assert.equal((await res.json()).errorCode, 0);
    assert.equal(await storedValue('A'), 'Female');
  });

  test('re-running create-profile without the field keeps the stored value', async () => {
    const res = await create('A');
    assert.equal((await res.json()).errorCode, 0);
    assert.equal(await storedValue('A'), 'Female');
  });

  test('update with an invalid value → 400 and the stored value is unchanged', async () => {
    const res = await update('A', { preferred_partner_gender: 'female' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).errorCode, 2);
    assert.equal(await storedValue('A'), 'Female');
  });

  test('update with "No preference" clears it to NULL; a new value sets it again', async () => {
    assert.equal((await (await update('A', { preferred_partner_gender: 'No preference' })).json()).errorCode, 0);
    assert.equal(await storedValue('A'), null);
    assert.equal((await (await update('A', { preferred_partner_gender: 'Male' })).json()).errorCode, 0);
    assert.equal(await storedValue('A'), 'Male');
    assert.equal((await (await update('A', { preferred_partner_gender: '' })).json()).errorCode, 0);
    assert.equal(await storedValue('A'), null);
  });

  test('updating other fields of a profile that never set it leaves it NULL', async () => {
    assert.equal((await (await update('B', { profession: 'Engineering' })).json()).errorCode, 0);
    assert.equal(await storedValue('B'), null);
  });
});
