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
  const extraUsers = [];
  // Quest XP the shared `user` has been paid so far: since task 076 every submit also advances the
  // seeded quests (First Term Match, Daily Player, ...), so daily XP = game XP + quest XP.
  let questXpPaid = 0;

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
    const ids = [user?.id, ...extraUsers.map((u) => u.id)].filter(Boolean);
    if (ids.length) await db.UserAccount.destroy({ where: { id: ids } }); // cascades to GameSession, UserDailyActivity, UserQuestProgress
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
    const body = await res.json();
    questXpPaid += body.questXpAwarded;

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
    assert.equal(days[0].xpEarned, rows[0].xpEarned + body.questXpAwarded);
  });

  test('an invalid result returns 400 and changes nothing', async () => {
    const cookie = await seedSession(user.id);
    const before = await db.UserAccount.findByPk(user.id, { raw: true });
    for (const body of [
      { ...game(), gameType: 'chess' },
      { ...game(), totalQuestions: 2.5 },
      { ...game(), score: 'lots' },
    ]) {
      const res = await submit(body, cookie);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    const after = await db.UserAccount.findByPk(user.id, { raw: true });
    assert.equal(after.xp, before.xp);
    assert.equal(after.level, before.level);
    assert.equal(after.gameStats, before.gameStats);
    assert.equal(await db.GameSession.count({ where: { userId: user.id } }), 1);
    assert.equal(await db.UserDailyActivity.sum('gamesCompleted', { where: { userId: user.id } }), 1);
  });

  test('XP uses the score clamped to totalQuestions', async () => {
    const res = await submit({ ...game(), score: 1000 }, await seedSession(user.id));
    assert.equal(res.status, 200);
    const body = await res.json();
    questXpPaid += body.questXpAwarded;
    assert.equal(body.xpAwarded, 75); // 10 + 5 × 10 + 15 for a perfect round

    const latest = await db.GameSession.findOne({ where: { userId: user.id }, order: [['id', 'DESC']], raw: true });
    assert.equal(latest.correct, 5);
    assert.equal(latest.xpEarned, 75);

    const sessions = await db.GameSession.findAll({ where: { userId: user.id }, raw: true });
    const days = await db.UserDailyActivity.findAll({ where: { userId: user.id }, raw: true });
    assert.equal(days.reduce((sum, d) => sum + d.xpEarned, 0), sessions.reduce((sum, s) => sum + s.xpEarned, 0) + questXpPaid);
    assert.equal(days.reduce((sum, d) => sum + d.gamesCompleted, 0), sessions.length);
  });

  test('a level-up matches what the dashboard reports', async () => {
    await db.UserAccount.update({ xp: 490, level: 1 }, { where: { id: user.id } });
    const res = await submit({ ...game(), score: 5 }, await seedSession(user.id));
    const body = await res.json();
    assert.equal(body.questXpAwarded, 0); // its quests were completed by the earlier games
    assert.equal(body.leveledUp, true);
    assert.equal(body.level, 2);
    assert.equal(body.totalXp, 65); // 490 + 75 - 500
    assert.equal(body.xpToNext, 1000);

    const { getLearningProgress } = await import('../src/Service/progressService.js');
    const learning = await getLearningProgress(user.id);
    assert.equal(learning.level, body.level);
    assert.equal(learning.xpIntoLevel, body.totalXp);
    assert.equal(learning.xpPerLevel, body.xpToNext);
  });

  describe('individual quests (task 076)', () => {
    let firstTermMatch;
    let grammarMaster;

    const freshUser = async () => {
      const u = await db.UserAccount.create({
        email: `test+${crypto.randomUUID()}@example.com`,
        firstName: 'Test',
        lastName: 'GamesSubmitQuests',
      });
      extraUsers.push(u);
      return u;
    };
    const play = async (u, gameType, score = 3) => {
      const res = await submit({ userId: u.id, gameType, score, totalQuestions: 5 }, await seedSession(u.id));
      assert.equal(res.status, 200);
      return res.json();
    };
    const questIn = (body, quest) => body.quests.find((q) => q.questId === quest.id);

    before(async () => {
      // Seeded in database-import-all-in-one.sql (CI and local bootstrap).
      firstTermMatch = await db.Quest.findOne({ where: { title: 'First Term Match', type: 'individual', isActive: true } });
      grammarMaster = await db.Quest.findOne({ where: { title: 'Grammar Master', type: 'individual', isActive: true } });
      assert.ok(firstTermMatch && grammarMaster, 'seeded individual quests are missing');
    });

    test("a new user's first Term Matching game completes First Term Match and pays its XP once (AC2, AC3)", async () => {
      const u = await freshUser();
      const first = await play(u, 'term-matching');
      const quest = questIn(first, firstTermMatch);
      assert.equal(quest.completed, true);
      assert.equal(quest.justCompleted, true);
      assert.equal(quest.progress, 1);
      assert.equal(quest.goal, firstTermMatch.goal);
      assert.equal(quest.xpReward, firstTermMatch.xpReward);

      const paidQuests = first.quests.filter((q) => q.justCompleted);
      assert.equal(first.questXpAwarded, paidQuests.reduce((sum, q) => sum + q.xpReward, 0));
      assert.equal(first.totalXp, first.xpAwarded + first.questXpAwarded); // level 1 holds 500
      const account = await db.UserAccount.findByPk(u.id, { raw: true });
      assert.equal(account.xp, first.totalXp);
      assert.equal(
        await db.ActivityEvent.count({ where: { recipientId: u.id, eventType: 'quest_completed', entityId: firstTermMatch.id } }),
        1
      );

      const second = await play(u, 'term-matching');
      assert.equal(questIn(second, firstTermMatch), undefined); // permanent + completed: skipped
      assert.equal(second.questXpAwarded, 0); // Daily Player is done for today too
      assert.equal(
        await db.ActivityEvent.count({ where: { recipientId: u.id, eventType: 'quest_completed', entityId: firstTermMatch.id } }),
        1
      );
      const days = await db.UserDailyActivity.findAll({ where: { userId: u.id }, raw: true });
      const games = await db.GameSession.findAll({ where: { userId: u.id }, raw: true });
      assert.equal(
        days.reduce((sum, d) => sum + d.xpEarned, 0),
        games.reduce((sum, g) => sum + g.xpEarned, 0) + first.questXpAwarded
      );
    });

    test("a game advances only its own type's quests (and any-game quests)", async () => {
      const u = await freshUser();
      const body = await play(u, 'grammar-quiz');
      const grammar = questIn(body, grammarMaster);
      assert.equal(grammar.progress, 1);
      assert.equal(grammar.completed, grammarMaster.goal <= 1);
      assert.equal(questIn(body, firstTermMatch), undefined);
      assert.ok(body.quests.every((q) => q.gameType === 'grammar-quiz' || q.gameType === null));
      const ftm = await db.UserQuestProgress.findOne({ where: { userId: u.id, questId: firstTermMatch.id }, raw: true });
      assert.equal(ftm, null);
    });

    test('an invalid result advances no quest', async () => {
      const u = await freshUser();
      const res = await submit({ userId: u.id, gameType: 'term-matching', score: 'lots', totalQuestions: 5 }, await seedSession(u.id));
      assert.equal(res.status, 400);
      assert.equal(await db.UserQuestProgress.count({ where: { userId: u.id } }), 0);
    });
  });
});
