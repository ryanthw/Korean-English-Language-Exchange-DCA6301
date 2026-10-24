// HTTP test for quest rewards (task 003 review follow-up): completing a quest awards its XP
// once. The completion check used to read `progress.completed` after update() had already
// set it, so no quest ever paid out. Uses this file's own quests on a unique gameType.
// Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);

describe('quest completion rewards', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const store = new session.MemoryStore();
  let db;
  let pool;
  let server;
  let baseUrl;
  let cookieName;
  let user;
  let team;
  const quests = [];
  const gameType = `test-${crypto.randomUUID().slice(0, 8)}`; // matches only this file's quests

  before(async () => {
    // Imported after SESSION_SECRET is set.
    const { createApp } = await import('../src/app.js');
    ({ SESSION_COOKIE_NAME: cookieName } = await import('../src/config/session.js'));
    ({ default: db } = await import('../src/models/index.js'));
    ({ pool } = await import('../src/config/connectDB.js'));

    user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'Quests',
    });
    team = await db.Team.create({
      name: `Test team ${crypto.randomUUID()}`,
      inviteCode: crypto.randomUUID().slice(0, 8),
      ownerID: user.id,
    });
    await db.TeamMember.create({ teamId: team.id, userId: user.id, role: 'owner' });
    for (const [type, xpReward] of [['individual', 7], ['team', 9]]) {
      quests.push(await db.Quest.create({
        title: `Test ${type} quest`, description: 'test', type, gameType, goal: 1, xpReward, resetType: 'permanent',
      }));
    }

    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    const questIds = quests.map((q) => q.id);
    if (questIds.length) {
      await db.UserQuestProgress.destroy({ where: { questId: questIds } });
      await db.TeamQuestProgress.destroy({ where: { questId: questIds } });
      await db.Quest.destroy({ where: { id: questIds } });
    }
    if (team) {
      await db.TeamMember.destroy({ where: { teamId: team.id } });
      await db.Team.destroy({ where: { id: team.id } });
    }
    if (user) await db.UserAccount.destroy({ where: { id: user.id } }); // cascades to UserDailyActivity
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
    fetch(`${baseUrl}/api/quests/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify(body),
    });

  test('an individual quest pays its XP once and records it for today', async () => {
    const cookie = await seedSession(user.id);
    const first = await post('user/increment', { userId: user.id, gameType }, cookie);
    assert.equal(first.status, 200);
    const { updated } = await first.json();
    assert.deepEqual(updated.find((u) => u.questId === quests[0].id), { questId: quests[0].id, progress: 1, completed: true });

    // Quests with gameType NULL ("any game") also match; a fresh user completes them for the first time too.
    const completedIds = updated.filter((u) => u.completed).map((u) => u.questId);
    const expectedXp = await db.Quest.sum('xpReward', { where: { id: completedIds } });
    assert.ok(expectedXp >= 7);

    const account = await db.UserAccount.findByPk(user.id, { raw: true });
    assert.equal(account.xp + (account.level - 1) * 500, expectedXp); // level 1 holds 500
    const [day] = await db.UserDailyActivity.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(day.xpEarned, expectedXp);

    // Permanent and already completed: no second payout.
    await post('user/increment', { userId: user.id, gameType }, cookie);
    assert.equal((await db.UserAccount.findByPk(user.id, { raw: true })).xp, account.xp);
  });

  test('a team quest adds its XP to the team once', async () => {
    const cookie = await seedSession(user.id);
    const res = await post('team/increment', { userId: user.id, gameType }, cookie);
    assert.equal(res.status, 200);
    const { updated } = await res.json();
    assert.deepEqual(updated.find((u) => u.questId === quests[1].id), { questId: quests[1].id, progress: 1, completed: true });
    assert.equal((await db.Team.findByPk(team.id, { raw: true })).totalXP, 9);

    await post('team/increment', { userId: user.id, gameType }, cookie);
    assert.equal((await db.Team.findByPk(team.id, { raw: true })).totalXP, 9);
  });
});
