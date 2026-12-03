// POST /api/login must not reveal whether an email has an account (D6KELE-118, task 085).
// Runs without MySQL: UserAccount.findOne is stubbed, so all three failure paths
// (unknown email, wrong password, row deleted between the two lookups) can be compared.
// auth.http.test.js covers the same thing against a real database when DB_HOST is set.
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import session from 'express-session';
import bcrypt from 'bcryptjs';

process.env.SESSION_SECRET = 'test-only-session-secret';
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');

const EMAIL = 'enum-test@example.test';
const PASSWORD = 'Right-password-1';
const account = { password: bcrypt.hashSync(PASSWORD, 4) };

const realFindOne = db.UserAccount.findOne;
/** Stub: `results` is what each successive findOne call returns (the service looks up twice). */
const stubFindOne = (...results) => {
  db.UserAccount.findOne = async () => results.shift() ?? null;
};

let server;
let baseUrl;
before(async () => {
  server = createApp({ sessionStore: new session.MemoryStore() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
afterEach(() => {
  db.UserAccount.findOne = realFindOne;
});
after(async () => {
  server.close();
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});

const login = async (password) => {
  const res = await fetch(`${baseUrl}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password }),
  });
  const sessionCookie = res.headers.getSetCookie().some((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
  return { status: res.status, body: await res.json(), sessionCookie };
};

describe('failed logins look the same (D6KELE-118)', () => {
  test('unknown email, wrong password and a vanished row give identical responses', async () => {
    stubFindOne(null);
    const unknownEmail = await login(PASSWORD);

    stubFindOne(account, account);
    const wrongPassword = await login('Wrong-password-1');

    stubFindOne(account, null);
    const vanishedRow = await login(PASSWORD);

    assert.deepEqual(unknownEmail, { status: 200, body: { errorCode: 1, message: 'Invalid username or password!', user: {} }, sessionCookie: false });
    assert.deepEqual(wrongPassword, unknownEmail);
    assert.deepEqual(vanishedRow, unknownEmail);
  });
});
