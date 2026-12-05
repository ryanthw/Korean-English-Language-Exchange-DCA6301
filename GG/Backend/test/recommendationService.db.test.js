// DB tests for recommendationService (task 005, step 4): the facts read from MySQL, the
// session-touch check behind rule 3, dismissals and AC3. Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('recommendationService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let svc;
  let recordActivity;
  let store;
  const users = {};
  const created = { quests: [], badges: [], friendRequests: [] };
  const HOUR = 3600000;

  const createUser = async (label) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `Rec${label}`,
      lastName: 'Secret-Last-Name',
    });
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', 'America/New_York'] }
    );
    users[label] = user;
    return user;
  };

  const befriend = async (a, b, status = 'accepted') => {
    created.friendRequests.push(await db.FriendRequest.create({
      requesterId: a.id, recipientId: b.id,
      pairUser1Id: Math.min(a.id, b.id), pairUser2Id: Math.max(a.id, b.id), status,
    }));
  };

  /** A session row for `user`, last touched `minutesAgo` minutes ago. */
  const sessionFor = async (user, minutesAgo, { expiresInHours = 24 } = {}) => {
    const sid = crypto.randomUUID();
    await db.Session.create({ sid, userId: user.id, expires: new Date(Date.now() + expiresInHours * HOUR), data: '{}' });
    await backdateSession(sid, minutesAgo);
    return sid;
  };

  // Bind (UTC), like the service: Date replacements would be written in local time.
  const backdateSession = (sid, minutesAgo) => db.sequelize.query('UPDATE Session SET updatedAt = $1 WHERE sid = $2', {
    bind: [new Date(Date.now() - minutesAgo * 60000), sid],
  });

  const drill = (userId, score, minutesAgo) => db.GameSession.create({
    userId, gameType: 'pronunciation-drill', score, correct: 1, total: 1, xpEarned: 0,
    status: 'completed', completedAt: new Date(Date.now() - minutesAgo * 60000),
  });

  const keysFor = async (user, sections = {}, at = new Date()) =>
    (await svc.getRecommendations(user.id, { social: { friends: 1 }, ...sections }, { at })).map((c) => c.key);

  before(async () => {
    process.env.SESSION_SECRET ??= 'test-only-session-secret';
    ({ default: db } = await import('../src/models/index.js'));
    svc = await import('../src/Service/recommendationService.js');
    ({ recordActivity } = await import('../src/Service/dailyActivityService.js'));
    const { createSessionStore } = await import('../src/config/session.js');
    store = createSessionStore();

    for (const label of ['me', 'online', 'stale', 'stranger', 'pending', 'other']) await createUser(label);
    await befriend(users.me, users.online);
    await befriend(users.stale, users.me);
    await befriend(users.me, users.pending, 'pending');
  });

  after(async () => {
    if (!db) return;
    store?.stopExpiringSessions?.();
    const ids = Object.values(users).map((u) => u.id);
    if (created.friendRequests.length) await db.FriendRequest.destroy({ where: { id: created.friendRequests.map((r) => r.id) } });
    if (created.quests.length) {
      await db.UserQuestProgress.destroy({ where: { questId: created.quests.map((q) => q.id) } });
      await db.Quest.destroy({ where: { id: created.quests.map((q) => q.id) } });
    }
    if (created.badges.length) await db.Badge.destroy({ where: { id: created.badges.map((b) => b.id) } });
    if (ids.length) {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] });
      await db.UserAccount.destroy({ where: { id: ids } }); // cascades to Session, GameSession, UserDailyActivity, RecommendationDismissal
    }
    await db.sequelize.close().catch(() => {});
    // Rule 5 asks the Matchmaking Service (task 028), which uses the mysql2 pool.
    const { pool } = await import('../src/config/connectDB.js');
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test("the session store's touch moves Session.updatedAt (rule 3's online signal)", async () => {
    const sid = crypto.randomUUID();
    const sess = { cookie: { originalMaxAge: HOUR, expires: new Date(Date.now() + HOUR).toISOString(), httpOnly: true, path: '/' }, userId: users.online.id };
    await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
    await backdateSession(sid, 60);
    assert.equal((await svc.loadFacts(users.me.id)).onlineFriends.length, 0);

    sess.cookie.expires = new Date(Date.now() + 2 * HOUR).toISOString(); // rolling: each request moves expires
    await new Promise((resolve, reject) => store.touch(sid, sess, (err) => (err ? reject(err) : resolve())));
    const row = await db.Session.findByPk(sid, { raw: true });
    assert.ok(Date.now() - new Date(row.updatedAt).getTime() < 60000, 'touch should set updatedAt to now');
    assert.deepEqual((await svc.loadFacts(users.me.id)).onlineFriends, [{ id: users.online.id, firstName: 'Reconline' }]);
    await db.Session.destroy({ where: { sid } });
  });

  test('online friends: accepted friends only, active in the last 5 minutes, not expired', async () => {
    await sessionFor(users.online, 1);
    await sessionFor(users.stale, 30); // a friend, but idle
    await sessionFor(users.stale, 1, { expiresInHours: -1 }); // recent but expired
    await sessionFor(users.stranger, 1); // online, not a friend
    await sessionFor(users.pending, 1); // request still pending
    await sessionFor(users.me, 0); // the caller's own session

    const facts = await svc.loadFacts(users.me.id);
    assert.deepEqual(facts.onlineFriends, [{ id: users.online.id, firstName: 'Reconline' }]);
    const keys = await keysFor(users.me);
    assert.ok(keys.includes(`say-hi:${users.online.id}`));

    // Seen from the other side of the friendship too (me is the requester there).
    assert.deepEqual((await svc.loadFacts(users.online.id)).onlineFriends.map((f) => f.id), [users.me.id]);
    await db.Session.destroy({ where: { userId: [users.online.id, users.stale.id, users.stranger.id, users.pending.id, users.me.id] } });
  });

  test("finishing a game removes play-today, and another user's game doesn't (AC3)", async () => {
    const at = new Date();
    assert.ok((await keysFor(users.me, {}, at)).includes('play-today'));
    await recordActivity(users.other.id, { gamesCompleted: 1 }, { at });
    assert.ok((await keysFor(users.me, {}, at)).includes('play-today'));
    await recordActivity(users.me.id, { gamesCompleted: 1, xpEarned: 10 }, { at });
    assert.ok(!(await keysFor(users.me, {}, at)).includes('play-today'));
    assert.deepEqual((await svc.loadFacts(users.me.id, {}, { at })).today, { gamesCompleted: 1, tutorSessions: 0, journalEntries: 0 });
  });

  // Needs task 060's journalEntries counter (migration 36 + DAILY_ACTIVITY_COUNTERS).
  test("the day's first checked journal entry removes journal-today, and another user's doesn't (task 066)", async () => {
    const at = new Date();
    assert.ok((await keysFor(users.me, {}, at)).includes('journal-today'));
    await recordActivity(users.other.id, { journalEntries: 1 }, { at });
    assert.ok((await keysFor(users.me, {}, at)).includes('journal-today'));
    await recordActivity(users.me.id, { journalEntries: 1 }, { at });
    assert.ok(!(await keysFor(users.me, {}, at)).includes('journal-today'));
  });

  test('pronunciation: the last 5 completed drills, newest first, only this user', async () => {
    for (const [score, minutesAgo] of [[90, 600], [50, 50], [55, 40], [60, 30], [65, 20], [40, 10]]) await drill(users.me.id, score, minutesAgo);
    await drill(users.other.id, 100, 1);
    await db.GameSession.create({ userId: users.me.id, gameType: 'pronunciation-drill', score: 100, xpEarned: 0, status: 'in_progress' });

    const facts = await svc.loadFacts(users.me.id);
    assert.deepEqual(facts.recentDrillScores, [40, 65, 60, 55, 50]);
    const card = (await svc.getRecommendations(users.me.id, { social: { friends: 1 } })).find((c) => c.reasonKey === 'weakPronunciation');
    assert.deepEqual(card?.params, { score: 54 });
  });

  test('quests: active individual quests with this user\'s progress, completed ones dropped', async () => {
    // A gameType of their own: with gameType NULL ("any game"), every POST /api/quests/user/increment
    // from another test file would write progress for them while this file deletes them (D6KELE-56).
    const gameType = `rec-${crypto.randomUUID().slice(0, 8)}`;
    const make = async (fields) => {
      // gameType goes last, so no call can set it back to NULL (PR #42 review).
      const quest = await db.Quest.create({ title: `Test quest ${crypto.randomUUID()}`, description: 'test', type: 'individual', goal: 3, resetType: 'permanent', ...fields, gameType });
      assert.equal(quest.gameType, gameType, 'every quest here keeps this file\'s own gameType');
      created.quests.push(quest);
      return quest;
    };
    const started = await make({});
    const done = await make({});
    const inactive = await make({ isActive: false });
    const team = await make({ type: 'team' });
    const daily = await make({ resetType: 'daily' });
    await db.UserQuestProgress.create({ userId: users.me.id, questId: started.id, progress: 2, completed: false });
    await db.UserQuestProgress.create({ userId: users.me.id, questId: done.id, progress: 3, completed: true });
    await db.UserQuestProgress.create({ userId: users.me.id, questId: daily.id, progress: 3, completed: true, lastResetAt: new Date(Date.now() - 48 * HOUR) });
    await db.UserQuestProgress.create({ userId: users.other.id, questId: done.id, progress: 0, completed: false });

    const quests = new Map((await svc.loadFacts(users.me.id)).quests.map((q) => [q.questId, q]));
    assert.deepEqual(quests.get(started.id), { questId: started.id, title: started.title, goal: 3, progress: 2 });
    assert.equal(quests.has(done.id), false);
    assert.equal(quests.has(inactive.id), false);
    assert.equal(quests.has(team.id), false);
    assert.equal(quests.get(daily.id)?.progress, 0); // yesterday's completion has reset
  });

  test('badges: criteriaType is looked up for milestones.next', async () => {
    const badge = await db.Badge.create({
      name: `Test badge ${crypto.randomUUID()}`, description: 'test', icon: '🧪', category: 'games', tier: 'bronze',
      criteriaType: 'games_played', criteriaValue: 5,
    });
    created.badges.push(badge);
    const next = [{ badgeId: badge.id, name: badge.name, icon: null, tier: 'bronze', progress: 4, goal: 5 }];
    const card = (await svc.getRecommendations(users.me.id, { social: { friends: 1 }, milestones: { recent: [], next } }))
      .find((c) => c.reasonKey === 'badgeClose');
    assert.deepEqual(card, {
      key: `badge:${badge.id}`, priority: 6, reasonKey: 'badgeClose',
      params: { badge: badge.name, remaining: 1, criteriaType: 'games_played' }, action: { route: '/games' },
    });
  });

  test('a dismissal hides the card until dismissedUntil, then it returns (AC2)', async () => {
    const at = new Date();
    const user = users.stranger; // no game today, so play-today applies
    assert.ok((await keysFor(user, {}, at)).includes('play-today'));

    const until = await svc.dismissRecommendation(user.id, 'play-today', { at });
    assert.equal(until.getTime(), at.getTime() + 24 * HOUR);
    assert.ok(!(await keysFor(user, {}, new Date(at.getTime() + HOUR))).includes('play-today'));
    assert.ok(!(await keysFor(user, {}, new Date(at.getTime() + 23.9 * HOUR))).includes('play-today'));
    assert.ok((await keysFor(user, {}, new Date(at.getTime() + 24.1 * HOUR))).includes('play-today'));

    // Another user's dismissal of the same key doesn't affect them.
    assert.ok((await keysFor(users.pending, {}, new Date(at.getTime() + HOUR))).includes('play-today'));
  });

  test('a repeat dismissal moves dismissedUntil forward (one row); invalid keys store nothing', async () => {
    const user = users.pending;
    const at = new Date('2026-10-25T12:00:00Z');
    await svc.dismissRecommendation(user.id, 'say-hi:31', { at });
    await svc.dismissRecommendation(user.id, 'say-hi:31', { at: new Date(at.getTime() + 5 * HOUR) });
    const rows = await db.RecommendationDismissal.findAll({ where: { userId: user.id, recKey: 'say-hi:31' }, raw: true });
    assert.equal(rows.length, 1);
    assert.equal(new Date(rows[0].dismissedUntil).getTime(), at.getTime() + 29 * HOUR);

    assert.equal(await svc.dismissRecommendation(user.id, '   ', { at }), null);
    assert.equal(await svc.dismissRecommendation(user.id, 'k'.repeat(101), { at }), null);
    assert.equal(await svc.dismissRecommendation(user.id, 'junk', { at }), null);
    assert.equal(await db.RecommendationDismissal.count({ where: { userId: user.id } }), 1);
  });

  test('a dismissal deletes only this user\'s expired rows', async () => {
    const at = new Date('2026-11-01T12:00:00Z');
    const past = new Date(at.getTime() - HOUR);
    await db.RecommendationDismissal.bulkCreate([
      { userId: users.other.id, recKey: 'badge:1', dismissedUntil: past },
      { userId: users.other.id, recKey: 'badge:2', dismissedUntil: new Date(at.getTime() + HOUR) },
      { userId: users.stranger.id, recKey: 'badge:1', dismissedUntil: past },
    ]);
    await svc.dismissRecommendation(users.other.id, 'streak', { at });
    const keys = async (user) => (await db.RecommendationDismissal.findAll({ where: { userId: user.id }, raw: true }))
      .map((r) => r.recKey).sort();
    assert.deepEqual(await keys(users.other), ['badge:2', 'streak']);
    assert.ok((await keys(users.stranger)).includes('badge:1'));
  });

  test('a brand-new user with no sections gets cards, never an error', async () => {
    const cards = await svc.getRecommendations(users.other.id);
    assert.ok(Array.isArray(cards));
    for (const c of cards) assert.ok(!JSON.stringify(c.params).includes('Secret-Last-Name'));
  });
});
