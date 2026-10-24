// HTTP tests for the per-route identity guards (tasks/001-session-auth.md, 001b; plan Appendix A).
// Logged in as A, every route that takes the acting user's id must answer 403 FORBIDDEN when
// that id is B. The guard runs before the handler, so these need no database.
// The "A acting as A is not blocked" cases reach the handlers and run only when DB_HOST is set.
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

const hasDb = Boolean(process.env.DB_HOST);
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
  // Same signing as express-session (cookie-signature): "s:<sid>.<base64 HMAC-SHA256 without padding>"
  const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
};

const A = 101;
const B = 202;
// Ids that match no row, so the "A as A" cases reach the handler without changing data.
const NO_ROW = 999999999;

// [method, path, body] where the acting user is B.
const actingAsB = {
  'accept/decline/reject (D6KELE-51)': [
    ['PUT', `/api/v1/friendRequests/${NO_ROW}/accept`, { userId: B }],
    ['PUT', `/api/v1/friendRequests/${NO_ROW}/reject`, { userId: B }],
    ['PUT', `/api/challenges/${NO_ROW}/accept`, { userId: B }],
    ['PUT', `/api/challenges/${NO_ROW}/decline`, { userId: B }],
    ['POST', `/api/teams/invites/${NO_ROW}/accept`, { userId: B }],
    ['POST', `/api/teams/invites/${NO_ROW}/decline`, { userId: B }],
  ],
};

// [method, path, body] where the acting user is A; must not be stopped by a guard.
const actingAsSelf = [
  ['PUT', `/api/v1/friendRequests/${NO_ROW}/accept`, { userId: A }],
  ['PUT', `/api/challenges/${NO_ROW}/decline`, { userId: A }],
  ['POST', `/api/teams/invites/${NO_ROW}/decline`, { userId: A }],
];

describe('logged in as A, acting as B → 403', () => {
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const [group, routes] of Object.entries(actingAsB)) {
    describe(group, () => {
      for (const [method, path, body] of routes) {
        test(`${method} ${path}`, async () => {
          const res = await callApi(method, path, { cookie, body });
          assert.equal(res.status, 403);
          assert.equal((await res.json()).code, 'FORBIDDEN');
        });
      }
    });
  }
});

describe('logged in as A, acting as A is not blocked', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const [method, path, body] of actingAsSelf) {
    test(`${method} ${path}`, async () => {
      const res = await callApi(method, path, { cookie, body });
      const json = await res.json().catch(() => ({}));
      // Handlers may answer 400/404 for the missing row; the guard's FORBIDDEN or a 5xx is a failure.
      assert.notEqual(json.code, 'FORBIDDEN', `${res.status} ${JSON.stringify(json)}`);
      assert.ok(res.status < 500, `${res.status} ${JSON.stringify(json)}`);
    });
  }
});
