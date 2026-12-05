// HTTP-level tests for sessions + auth guards (tasks/001-session-auth.md, 001a).
// Uses createApp() with express-session's MemoryStore. Cases that need MySQL
// (real register/login) run only when DB_HOST is set, as in CI.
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

const store = new session.MemoryStore();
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

const callApi = (method, path, { cookie, body, headers = {} } = {}) =>
  fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

/** Puts a session for `userId` straight into the store; returns its sid and signed cookie. */
const seedSession = async (userId) => {
  const sid = crypto.randomUUID();
  const sess = {
    cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: '/' },
    userId,
  };
  await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
  // Same signing as express-session (cookie-signature): "s:<sid>.<base64 HMAC-SHA256 without padding>"
  const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
  return { sid, cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(`s:${sid}.${signature}`)}` };
};

const storedSession = (sid) =>
  new Promise((resolve, reject) => store.get(sid, (err, sess) => (err ? reject(err) : resolve(sess))));

/** True if any `password` field or bcrypt hash appears anywhere in a JSON body. */
const leaksPassword = (body) =>
  JSON.stringify(body, (key, value) => {
    if (key === 'password') throw new Error('password field');
    return value;
  }).match(/\$2[aby]\$\d{2}\$/) !== null;
const hasPasswordLeak = (body) => {
  try {
    return leaksPassword(body);
  } catch {
    return true;
  }
};

const cookieFrom = (res) => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
  return raw ? raw.split(';')[0] : null;
};

describe('without a session', () => {
  test('health check is public', async () => {
    const res = await callApi('GET', '/api/health');
    assert.equal(res.status, 200);
  });

  for (const [method, path] of [
    ['GET', '/api/v1/friends/1'],
    ['DELETE', '/api/v1/delete-user/1'],
    ['POST', '/api/games/award-xp'],
    ['GET', '/api/v1/meetings/1'],
    ['GET', '/API/V1/FRIENDS/1'],
  ]) {
    test(`${method} ${path} → 401`, async () => {
      const res = await callApi(method, path, method === 'POST' ? { body: { userId: 1, xpAmount: 10 } } : {});
      assert.equal(res.status, 401);
      assert.equal((await res.json()).code, 'UNAUTHENTICATED');
    });
  }

  test('login and register stay reachable (their own 400 for an empty body)', async () => {
    assert.equal((await callApi('POST', '/api/login', { body: {} })).status, 400);
    assert.equal((await callApi('POST', '/api/v1/register', { body: {} })).status, 400);
  });

  test('register: a first name is required and names are capped at 255 characters (D6KELE-34)', async () => {
    const base = { email: 'never-saved@example.test', password: 'Test-password-1' };
    for (const body of [
      { ...base, lastName: 'Kim' },
      { ...base, firstName: '   ', lastName: 'Kim' },
      { ...base, firstName: 'a'.repeat(256) },
      { ...base, firstName: 'Alex', lastName: 'k'.repeat(256) },
    ]) {
      const res = await callApi('POST', '/api/v1/register', { body });
      assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
      assert.equal((await res.json()).errorCode, 1);
    }
  });

  test('GET /api/auth/me → 401', async () => {
    const res = await callApi('GET', '/api/auth/me');
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'UNAUTHENTICATED');
  });

  test('logout without a session still answers 200', async () => {
    assert.equal((await callApi('POST', '/api/logout')).status, 200);
  });

  test('writes from another gatech.edu site are rejected before any handler runs (CSRF)', async () => {
    const form = (origin) =>
      fetch(`${baseUrl}/api/logout`, {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'x=1',
      });
    const res = await form('https://evil.gatech.edu');
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, 'FORBIDDEN');
    assert.equal((await form('http://localhost:5173')).status, 200);
  });

  test('legacy non-/api routes need a session', async () => {
    assert.equal((await callApi('GET', '/Chats/1')).status, 401);
    assert.equal((await callApi('POST', '/Message', { body: { chatId: 1, senderId: 1, text: 'hi' } })).status, 401);
  });

  test('SPA pages that share a legacy prefix are not blocked', async () => {
    for (const path of ['/register', '/chat/5', '/login']) {
      const res = await callApi('GET', path, { headers: { Accept: 'text/html' } });
      assert.notEqual(res.status, 401, path);
    }
  });
});

describe('logged in as user A', () => {
  const A = 101;
  const B = 202;
  let a;

  before(async () => {
    a = await seedSession(A);
  });

  for (const [method, path, body] of [
    ['DELETE', `/api/v1/delete-user/${B}`],
    ['POST', '/api/games/award-xp', { userId: B, xpAmount: 10 }],
    ['POST', '/api/v1/create-profile', { id: B }],
    ['PUT', '/api/v1/update-profile', { id: B }],
    ['GET', `/api/v1/chats/${B}`],
    ['PUT', `/api/v1/createChat/${B}/${A}`],
    ['GET', `/api/v1/conversation/${B}/${A}`],
    ['POST', '/api/v1/messages', { chatId: 1, senderId: B, text: 'hi' }],
    ['PUT', '/api/v1/chats/1/privacy', { userId: B, aiAccessAllowed: true }],
    ['POST', '/api/v1/ai-assistant/parse/1', { userId: B }],
    ['GET', `/Chats/${B}`],
    ['POST', '/CreateProfile', { id: B }],
  ]) {
    test(`${method} ${path} for user B → 403`, async () => {
      const res = await callApi(method, path, { cookie: a.cookie, body });
      assert.equal(res.status, 403);
      assert.equal((await res.json()).code, 'FORBIDDEN');
    });
  }

  for (const [method, path] of [
    ['GET', '/api/v1/users'],
    ['POST', '/api/v1/create-user'],
    ['PUT', '/api/v1/update-user'],
  ]) {
    test(`removed endpoint ${method} ${path} → 404`, async () => {
      const res = await callApi(method, path, { cookie: a.cookie, body: method === 'GET' ? undefined : {} });
      assert.equal(res.status, 404);
    });
  }

  test('a forged cookie is not a session', async () => {
    const forged = a.cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    assert.equal((await callApi('GET', '/api/v1/friends/1', { cookie: forged })).status, 401);
  });
});

describe('logout', () => {
  test('ends only the caller\'s session and clears its cookie', async () => {
    const a = await seedSession(301);
    const b = await seedSession(302);

    const res = await callApi('POST', '/api/logout', { cookie: a.cookie });
    assert.equal(res.status, 200);
    const cleared = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=;`));
    assert.ok(cleared, 'logout clears the session cookie');

    assert.equal(await storedSession(a.sid), undefined);
    assert.equal((await storedSession(b.sid)).userId, 302);
    assert.equal((await callApi('GET', '/api/v1/friends/301', { cookie: a.cookie })).status, 401);
  });
});

const hasDb = Boolean(process.env.DB_HOST);
describe('with MySQL (register, login, /me, delete)', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `${Date.now()}-${process.pid}`;
  const password = 'Test-password-1';
  const users = {};

  const register = async (label) => {
    const email = `auth-test-${label}-${stamp}@example.test`;
    const res = await callApi('POST', '/api/v1/register', {
      body: { firstName: `Test${label}`, lastName: 'User', email, password },
    });
    const body = await res.json();
    assert.equal(body.errorCode, 0, body.message);
    users[label] = { id: body.id, email, cookie: cookieFrom(res), registerRes: res, registerBody: body };
  };

  before(async () => {
    await register('A');
    await register('B');
    // B needs a UserProfile row for getUserProfile/B to return 200.
    const cfg = getProfileCustomizationOptions();
    const profile = await callApi('POST', '/api/v1/create-profile', {
      cookie: users.B.cookie,
      body: {
        id: users.B.id,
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
      },
    });
    assert.equal((await profile.json()).errorCode, 0);
  });

  after(async () => {
    // Clean up: each user deletes their own account (also tests the allowed case).
    for (const u of Object.values(users)) {
      const login = await callApi('POST', '/api/login', { body: { email: u.email, password } });
      const cookie = cookieFrom(login);
      if (cookie) await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie });
    }
  });

  test('register sets an HttpOnly, SameSite=Lax session cookie and no password in the body', async () => {
    const raw = users.A.registerRes.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    assert.ok(raw);
    assert.match(raw, /HttpOnly/i);
    assert.match(raw, /SameSite=Lax/i);
    assert.equal(hasPasswordLeak(users.A.registerBody), false);
  });

  test('register accepts a one-word name such as 김민수 (no last name; D6KELE-34)', async () => {
    const email = `auth-test-oneword-${stamp}@example.test`;
    const res = await callApi('POST', '/api/v1/register', {
      body: { firstName: ' 김민수 ', lastName: '', email, password },
    });
    const body = await res.json();
    assert.equal(body.errorCode, 0, body.message);
    users.oneWord = { id: body.id, email };
    const saved = await db.UserAccount.findByPk(body.id);
    assert.equal(saved.firstName, '김민수');
    assert.equal(saved.lastName, '');
  });

  test('a wrong password and an unknown email get identical responses (D6KELE-118)', async () => {
    const attempt = async (email, pw) => {
      const res = await callApi('POST', '/api/login', { body: { email, password: pw } });
      return { status: res.status, body: await res.json(), cookie: cookieFrom(res) };
    };
    const wrongPassword = await attempt(users.A.email, 'Wrong-password-1');
    const unknownEmail = await attempt(`auth-test-nobody-${stamp}@example.test`, password);
    assert.deepEqual(wrongPassword, unknownEmail);
    assert.equal(wrongPassword.status, 200);
    assert.equal(wrongPassword.body.errorCode, 1);
    assert.equal(wrongPassword.cookie, null);
  });

  test('login sets the cookie; /me returns the user without a password', async () => {
    const login = await callApi('POST', '/api/login', { body: { email: users.A.email, password } });
    assert.equal(login.status, 200);
    const loginBody = await login.json();
    assert.equal(hasPasswordLeak(loginBody), false);
    const cookie = cookieFrom(login);
    assert.ok(cookie);
    assert.notEqual(cookie, users.A.cookie, 'login issues a new session id');

    const me = await callApi('GET', '/api/auth/me', { cookie });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.id, users.A.id);
    assert.equal(hasPasswordLeak(meBody), false);
  });

  test('another user\'s public profile is still readable; getUser has no password', async () => {
    const profile = await callApi('GET', `/api/v1/getUserProfile/${users.B.id}`, { cookie: users.A.cookie });
    assert.equal(profile.status, 200);
    const account = await callApi('GET', `/api/getUser/${users.B.id}`, { cookie: users.A.cookie });
    assert.equal(account.status, 200);
    const accountBody = await account.json();
    assert.equal(hasPasswordLeak(accountBody), false);
    assert.equal('email' in accountBody, false, 'another user\'s email is never returned (D6KELE-77)');
  });

  test('A can award XP to A but not to B', async () => {
    const own = await callApi('POST', '/api/games/award-xp', { cookie: users.A.cookie, body: { userId: users.A.id, xpAmount: 1 } });
    assert.equal(own.status, 200);
    const other = await callApi('POST', '/api/games/award-xp', { cookie: users.A.cookie, body: { userId: users.B.id, xpAmount: 1 } });
    assert.equal(other.status, 403);
  });

  test('A cannot delete B; B still exists', async () => {
    const res = await callApi('DELETE', `/api/v1/delete-user/${users.B.id}`, { cookie: users.A.cookie });
    assert.equal(res.status, 403);
    const me = await callApi('GET', '/api/auth/me', { cookie: users.B.cookie });
    assert.equal(me.status, 200);
  });

  test('logging out A keeps B logged in', async () => {
    const res = await callApi('POST', '/api/logout', { cookie: users.A.cookie });
    assert.equal(res.status, 200);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie: users.A.cookie })).status, 401);
    assert.equal((await callApi('GET', '/api/auth/me', { cookie: users.B.cookie })).status, 200);
  });
});
