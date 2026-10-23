// HTTP test for POST /api/games/submit (task 003, step 3): a finished solo game
// saves one completed GameSession and counts toward today's UserDailyActivity.
// Uses createApp() (task 001a) with a MemoryStore session. Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);

describe('POST /api/games/submit', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const store = new session.MemoryStore();
  let db;
  let pool;
  let server;
  let baseUrl;
  let cookieName;
  let user;

  before(async () => {
    // Imported after SESSION_SECRET is set.
    const { createApp } = await import('../src/app.js');
    ({ SESSION_COOKIE_NAME: cookieName } = await import('../src/config/session.js'));
    ({ default: db } = await import('../src/models/index.js'));
    ({ pool } = await import('../src/config/connectDB.js'));

    user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'GamesSubmit',
    });

    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (user) await db.UserAccount.destroy({ where: { id: user.id } }); // cascades to GameSession, UserDailyActivity
    await db?.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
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
    return `${cookieName}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
  };

  const submit = (body, cookie) =>
    fetch(`${baseUrl}/api/games/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });

  const game = () => ({ userId: user.id, gameType: 'term-matching', score: 3, totalQuestions: 5 });

  test('without a session it returns 401 and saves nothing', async () => {
    const res = await submit(game());
    assert.equal(res.status, 401);
    assert.equal(await db.GameSession.count({ where: { userId: user.id } }), 0);
  });

  test('a finished game saves one completed row and counts toward today', async () => {
    const res = await submit(game(), await seedSession(user.id));
    assert.equal(res.status, 200);

    const rows = await db.GameSession.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, 'completed');
    assert.equal(rows[0].gameType, 'term-matching');
    assert.equal(rows[0].score, 60);
    assert.equal(rows[0].correct, 3);
    assert.equal(rows[0].total, 5);

    const days = await db.UserDailyActivity.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(days.length, 1);
    assert.equal(days[0].gamesCompleted, 1);
    assert.equal(days[0].xpEarned, rows[0].xpEarned);
  });
});
