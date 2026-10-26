// HTTP tests for POST /api/dashboard/recommendations/:key/dismiss (task 005, step 5).
// 401/400/403 need no database; the 204 cases run only when DB_HOST is set.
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

describe('POST /api/dashboard/recommendations/:key/dismiss', () => {
  const store = new session.MemoryStore();
  let server;
  let baseUrl;
  let user;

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

  const dismiss = (key, { cookie, headers = {} } = {}) =>
    fetch(`${baseUrl}/api/dashboard/recommendations/${key}/dismiss`, {
      method: 'POST',
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...headers },
    });

  before(async () => {
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (user) await db.UserAccount.destroy({ where: { id: user.id } }); // cascades to RecommendationDismissal
    await db.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test('401 without a session', async () => {
    const res = await dismiss('play-today');
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'UNAUTHENTICATED');
  });

  test('400 for a blank, unknown or > 100-character key', async () => {
    const cookie = await seedSession(999999999);
    for (const key of ['%20%20', 'k'.repeat(101), 'junk', 'say-hi%3Aabc']) {
      const res = await dismiss(key, { cookie });
      assert.equal(res.status, 400, key);
      assert.equal((await res.json()).code, 'VALIDATION_ERROR');
    }
  });

  test('403 from a foreign origin (CSRF check)', async () => {
    const cookie = await seedSession(999999999);
    const res = await dismiss('play-today', { cookie, headers: { Origin: 'https://evil.example.com' } });
    assert.equal(res.status, 403);
  });

  describe('with a database', { skip: !hasDb && 'DB_HOST not set' }, () => {
    before(async () => {
      user = await db.UserAccount.create({
        email: `test+${crypto.randomUUID()}@example.com`,
        firstName: 'Test',
        lastName: 'DismissHttp',
      });
    });

    test('204 stores the dismissal for the session user, for 24 h', async () => {
      const before = Date.now();
      const res = await dismiss('say-hi%3A31', { cookie: await seedSession(user.id) });
      assert.equal(res.status, 204);
      assert.equal(await res.text(), '');
      const row = await db.RecommendationDismissal.findOne({ where: { userId: user.id, recKey: 'say-hi:31' }, raw: true });
      const hours = (new Date(row.dismissedUntil).getTime() - before) / 3600000;
      assert.ok(hours > 23.9 && hours <= 24.01, `dismissedUntil is ${hours} h ahead`);
    });

    test('a dismissal on one device hides the card on another (AC2)', async () => {
      const laptop = await seedSession(user.id);
      const phone = await seedSession(user.id);
      assert.equal((await dismiss('play-today', { cookie: phone })).status, 204);
      assert.equal((await dismiss('play-today', { cookie: laptop })).status, 204); // repeat: still one row
      assert.equal(await db.RecommendationDismissal.count({ where: { userId: user.id, recKey: 'play-today' } }), 1);

      const { getRecommendations } = await import('../src/Service/recommendationService.js');
      const keys = (await getRecommendations(user.id, { social: { friends: 1 } })).map((c) => c.key);
      assert.ok(!keys.includes('play-today'));
    });
  });
});
