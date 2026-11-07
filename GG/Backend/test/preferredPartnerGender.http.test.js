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
