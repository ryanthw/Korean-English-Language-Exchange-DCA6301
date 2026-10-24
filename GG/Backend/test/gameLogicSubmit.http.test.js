// HTTP test for the gameLogicRoutes start/submit flow (task 003, review 3 and 9): a finished
// game is recorded once, so today's UserDailyActivity matches its GameSession row.
// Uses createApp() (task 001a) with a MemoryStore session. Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);

describe('POST /api/games/<type>/submit', { skip: !hasDb && 'DB_HOST not set' }, () => {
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
      lastName: 'GameLogicSubmit',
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

  const post = (path, body, cookie) =>
    fetch(`${baseUrl}/api/games/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    });

  test('a finished term-matching round adds its XP (plus any quest XP) and one game to today, once', async () => {
    const cookie = await seedSession(user.id);
    const start = await post('term-matching/start', { userId: user.id, count: 4 }, cookie);
    assert.equal(start.status, 200);
    const { pairs } = await start.json();

    // Three right, one wrong.
    const answers = pairs.map((p, i) => ({ id: p.id, english: i === 0 ? 'wrong' : p.english }));
    const res = await post('term-matching/submit', { userId: user.id, answers }, cookie);
    assert.equal(res.status, 200);
    const result = await res.json();
    assert.equal(result.correct, 3);

    const sessions = await db.GameSession.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].xpEarned, result.xpEarned);

    // Seeded quests the round completes (first time, fresh user) pay out through awardXp.
    const completedIds = result.questUpdates.filter((u) => u.completed).map((u) => u.questId);
    const questXp = completedIds.length ? await db.Quest.sum('xpReward', { where: { id: completedIds } }) : 0;

    const days = await db.UserDailyActivity.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(days.length, 1);
    assert.equal(days[0].gamesCompleted, 1);
    assert.equal(days[0].xpEarned, result.xpEarned + questXp);
    const account = await db.UserAccount.findByPk(user.id, { raw: true });
    assert.equal(account.xp, result.xpEarned + questXp); // level 1 holds 500, so no level-up here
  });
});
