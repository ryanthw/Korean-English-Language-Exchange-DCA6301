// HTTP tests for GET /api/dashboard/summary (task 009, step 3).
// The 401 and route-removal cases need no database; the rest run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';
import { assertSummaryShape, EMPTY_SHAPES } from './dashboardContract.js';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { addDays, localDateFor } = await import('../src/Service/localDate.js');

describe('GET /api/dashboard/summary', () => {
  const store = new session.MemoryStore();
  const created = [];
  let server;
  let baseUrl;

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

  const request = (method, path, { cookie, body } = {}) =>
    fetch(baseUrl + path, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

  const summaryFor = async (cookie, query = '') => {
    const res = await request('GET', `/api/dashboard/summary${query}`, { cookie });
    assert.equal(res.status, 200);
    return { res, body: await res.json() };
  };

  const createUser = async (firstName, fields = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`, firstName, lastName: 'Summary', ...fields,
    });
    created.push(user.id);
    return user;
  };

  const createProfile = (user, fields = {}) => {
    const row = {
      native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Beginner',
      age: 33, gender: 'Other', profession: 'Student', default_time_zone: 'America/New_York', ...fields,
    };
    const cols = Object.keys(row);
    return db.sequelize.query(
      `INSERT INTO UserProfile (id, ${cols.join(', ')}, createdAt, updatedAt) VALUES (?, ${cols.map(() => '?').join(', ')}, NOW(), NOW())`,
      { replacements: [user.id, ...Object.values(row)] }
    );
  };

  before(async () => {
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    if (hasDb && created.length) {
      const { Op } = db.Sequelize;
      // Chats: the v5 import's FKs don't cascade, so messages, then chats, before the accounts.
      const chats = await db.ChatModel.findAll({ where: { [Op.or]: [{ senderId: created.map(String) }, { receiverId: created.map(String) }] }, attributes: ['id'], raw: true });
      if (chats.length) {
        await db.MessageModel.destroy({ where: { chatId: chats.map((c) => c.id) } });
        await db.ChatModel.destroy({ where: { id: chats.map((c) => c.id) } });
      }
      await db.FriendRequest.destroy({ where: { [Op.or]: [{ requesterId: created }, { recipientId: created }] } });
      await db.Meeting.destroy({ where: { [Op.or]: [{ user1_id: created }, { user2_id: created }] } });
      for (const model of ['GameSession', 'UserBadge', 'UserQuestProgress', 'UserDailyActivity', 'RecommendationDismissal']) {
        if (db[model]) await db[model].destroy({ where: { userId: created } });
      }
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } });
    }
    await db.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  test('401 without a session (AC1)', async () => {
    const res = await request('GET', '/api/dashboard/summary');
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, 'UNAUTHENTICATED');
  });

  test('the v5 GET /api/v1/dashboard/:userId is gone (plan D3)', async () => {
    const res = await request('GET', '/api/v1/dashboard/1', { cookie: await seedSession(1) });
    assert.equal(res.status, 404);
  });

  describe('with a database', { skip: !hasDb && 'DB_HOST not set' }, () => {
    test('a brand-new user gets every section in the contract’s shape (AC1, AC3, plan D2)', async () => {
      const user = await createUser('Newbie');
      const { res, body } = await summaryFor(await seedSession(user.id));
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assertSummaryShape(body);
      assert.deepEqual(body.profile, {
        firstName: 'Newbie', photo: null, nativeLanguage: null, targetLanguage: null, proficiency: null, profileComplete: false,
      });
      for (const name of ['learning', 'social', 'streak', 'upcoming', 'activity']) {
        assert.deepEqual(body[name], EMPTY_SHAPES[name], name);
      }
      // Level 1 is already 1/2 of "Level 2", so a new user's next badges aren't empty (task 015, D2).
      assert.deepEqual(body.milestones.recent, []);
      assert.deepEqual(body.milestones.next.map((b) => [b.name, b.progress, b.goal]), [['Level 2', 1, 2], ['Level 5', 1, 5]]);
      assert.equal(body.trends.range, '30d');
      assert.equal(body.trends.points.length, 30);
      assert.equal(body.trends.points.at(-1).date, localDateFor(new Date(), 'UTC')); // no profile → UTC
      assert.ok(body.trends.points.every((p) => p.xpEarned === 0 && p.activities === 0));
      // A new user still gets the rule cards (plan D2): the tutor is enabled and unused → tutor
      // (priority 4, ahead of find-partner), no friends → find-partner, no game today → play-today, and a quest card when the DB has an active individual quest (rule 8). With only
      // two cards, the fill adds the closest badge, Level 2 (task 015). No checked journal entry today →
      // journal-today (priority 8, after a quest card by rule order, before play-today; task 066).
      const keys = body.recommendations.map((r) => r.key);
      const activeQuests = await db.Quest.count({ where: { isActive: true, type: 'individual' } });
      assert.equal(keys[0], 'tutor');
      assert.equal(keys[1], 'find-partner');
      assert.equal(keys.at(-2), 'journal-today');
      assert.equal(keys.at(-1), 'play-today');
      assert.deepEqual(keys.filter((k) => !['tutor', 'find-partner', 'journal-today', 'play-today'].includes(k)).map((k) => k.split(':')[0]),
        activeQuests > 0 ? ['quest'] : ['badge']);
    });

    test('range: 7d → 7 points, all → weekly, anything else → 30d (AC2)', async () => {
      const cookie = await seedSession((await createUser('Ranger')).id);
      const week = (await summaryFor(cookie, '?range=7d')).body.trends;
      assert.equal(week.range, '7d');
      assert.equal(week.points.length, 7);
      const all = (await summaryFor(cookie, '?range=all')).body.trends;
      assert.equal(all.range, 'all');
      assert.equal(all.bucket, 'week');
      for (const query of ['?range=bogus', '?range=', '', '?range=7d&range=30d']) {
        const trends = (await summaryFor(cookie, query)).body.trends;
        assert.equal(trends.range, '30d', query);
        assert.equal(trends.points.length, 30, query);
      }
    });

    test('user A never sees user B’s data, and B only sees A’s public fields (AC3, AC5)', async () => {
      const a = await createUser('Ana', { profileImage: '/uploads/ana.png' });
      const b = await createUser('Bea', { profileImage: '/uploads/bea.png', lastName: 'Secretlastname' });
      await createProfile(a, { native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Beginner' });
      await createProfile(b, { native_language: 'Korean', target_language: 'English', target_language_proficiency: 'Fluent', age: 41, default_time_zone: 'Asia/Seoul' });
      await db.Meeting.create({ user1_id: a.id, user2_id: b.id, day_of_week: 'Friday', start_time: '19:00:00', end_time: '20:00:00' });
      await db.FriendRequest.create({
        requesterId: a.id, recipientId: b.id, pairUser1Id: Math.min(a.id, b.id), pairUser2Id: Math.max(a.id, b.id),
        status: 'pending', lastActionBy: a.id,
      });

      const forA = (await summaryFor(await seedSession(a.id))).body;
      const forB = (await summaryFor(await seedSession(b.id))).body;
      assertSummaryShape(forA);
      assertSummaryShape(forB);

      assert.deepEqual(forA.profile, {
        firstName: 'Ana', photo: '/uploads/ana.png', nativeLanguage: 'English', targetLanguage: 'Korean', proficiency: 'Beginner', profileComplete: true,
      });
      assert.equal(forB.profile.firstName, 'Bea');
      assert.equal(forB.profile.proficiency, 'Fluent');

      // The meeting shows the other participant, as a PublicUser only.
      assert.deepEqual(forA.upcoming.meetings.map((m) => m.partner), [{ id: b.id, firstName: 'Bea', photo: '/uploads/bea.png' }]);
      assert.deepEqual(forB.upcoming.meetings.map((m) => m.partner), [{ id: a.id, firstName: 'Ana', photo: '/uploads/ana.png' }]);
      // The friend request is pending on B's side only.
      assert.equal(forA.upcoming.pending.friendRequests, 0);
      assert.equal(forB.upcoming.pending.friendRequests, 1);
      assert.deepEqual(forB.upcoming.pending.items[0].from, { id: a.id, firstName: 'Ana', photo: '/uploads/ana.png' });

      // B's private fields and B's own profile values never reach A (B's photo is public, checked above).
      const rawA = JSON.stringify(forA);
      for (const secret of [b.email, 'Secretlastname', 'Fluent', 'Asia/Seoul']) {
        assert.ok(!rawA.includes(secret), `A's summary contains ${secret}`);
      }
      assert.ok(!JSON.stringify(forB).includes(a.email));
    });
    test('social and milestones come from their services (task 015, D6KELE-44)', async () => {
      const c = await createUser('Cal');
      const d = await createUser('Dee', { profileImage: '/uploads/dee.png', lastName: 'Secretdee' });
      await createProfile(c, { default_time_zone: 'America/New_York' });
      await createProfile(d);
      await db.FriendRequest.create({
        requesterId: d.id, recipientId: c.id, pairUser1Id: Math.min(c.id, d.id), pairUser2Id: Math.max(c.id, d.id),
        status: 'accepted', lastActionBy: c.id,
      });
      const chat = await db.ChatModel.create({ senderId: String(c.id), receiverId: String(d.id) });
      await db.MessageModel.create({ chatId: chat.id, senderId: c.id, text: 'hi' });
      await db.MessageModel.create({ chatId: chat.id, senderId: d.id, text: 'hello' });
      const firstSteps = await db.Badge.findOne({ where: { name: 'First Steps' } });
      if (firstSteps) await db.UserBadge.create({ userId: c.id, badgeId: firstSteps.id, earnedAt: new Date() });

      const body = (await summaryFor(await seedSession(c.id))).body;
      assertSummaryShape(body);
      assert.deepEqual(body.social, {
        friends: 1, messagesThisWeek: 1, callsAndMeetingsThisWeek: 0,
        mostActivePartner: { id: d.id, firstName: 'Dee', photo: '/uploads/dee.png' },
      });
      if (firstSteps) assert.deepEqual(body.milestones.recent.map((b) => b.badgeId), [firstSteps.id]);
      assert.equal(body.milestones.next.length, 2);
      // With a friend, rule 5 no longer fires (it did for everyone while social was a stub).
      assert.ok(!body.recommendations.some((r) => r.key === 'find-partner'));
      const raw = JSON.stringify(body);
      for (const secret of [d.email, 'Secretdee']) assert.ok(!raw.includes(secret), `C's summary contains ${secret}`);
    });

    test('streak comes from streakService (task 021, D6KELE-21)', async () => {
      const e = await createUser('Eve');
      await createProfile(e, { default_time_zone: 'America/New_York' });
      // The summary uses the current time, so the rows are dated from the user's local today.
      const today = localDateFor(new Date(), 'America/New_York');
      await db.UserDailyActivity.bulkCreate([
        { userId: e.id, activityDate: addDays(today, -2), gamesCompleted: 1 },
        { userId: e.id, activityDate: addDays(today, -1), chatMessages: 3 },
      ]);
      const cookie = await seedSession(e.id);
      // Practiced the last two days but not yet today: still a 2-day streak, and the "keep your streak" card shows.
      const before = (await summaryFor(cookie)).body;
      assert.deepEqual(before.streak, { days: 2, practicedToday: false });
      assert.ok(before.recommendations.some((r) => r.key === 'streak'));
      await db.UserDailyActivity.create({ userId: e.id, activityDate: today, callsCompleted: 1 });
      const after = (await summaryFor(cookie)).body;
      assert.deepEqual(after.streak, { days: 3, practicedToday: true });
      assert.ok(!after.recommendations.some((r) => r.key === 'streak'));
    });

    test('a dismissed play-today card is gone from the next summary (AC7)', async () => {
      const cookie = await seedSession((await createUser('Dismisser')).id);
      assert.ok((await summaryFor(cookie)).body.recommendations.some((r) => r.key === 'play-today'));
      const dismiss = await request('POST', '/api/dashboard/recommendations/play-today/dismiss', { cookie });
      assert.equal(dismiss.status, 204);
      assert.ok(!(await summaryFor(cookie)).body.recommendations.some((r) => r.key === 'play-today'));
    });

    test('finishing a game removes play-today and shows in learning and trends (AC7, IP US2 AC5)', async () => {
      const user = await createUser('Gamer');
      await createProfile(user);
      const cookie = await seedSession(user.id);
      const beforeGame = (await summaryFor(cookie)).body;
      assert.ok(beforeGame.recommendations.some((r) => r.key === 'play-today'));

      const submit = await request('POST', '/api/games/submit', {
        cookie, body: { userId: user.id, gameType: 'term-matching', score: 8, totalQuestions: 10 },
      });
      assert.equal(submit.status, 200, await submit.clone().text());

      const afterGame = (await summaryFor(cookie)).body;
      assert.ok(!afterGame.recommendations.some((r) => r.key === 'play-today'));
      assert.equal(afterGame.learning.gamesPlayed, beforeGame.learning.gamesPlayed + 1);
      const today = afterGame.trends.points.at(-1);
      assert.equal(today.date, localDateFor(new Date(), 'America/New_York')); // the user's zone
      assert.ok(today.xpEarned > 0 && today.activities >= 1);
    });

    test('the quest card opens the Quests view and is gone once its quest is done (task 076, AC2–AC4)', async () => {
      // Seeded "First Term Match" (goal 1, lowest id) is a new user's first quest card.
      const ftm = await db.Quest.findOne({ where: { title: 'First Term Match', type: 'individual', isActive: true } });
      assert.ok(ftm, 'seeded First Term Match quest is missing');
      const user = await createUser('Quester');
      await createProfile(user);
      const cookie = await seedSession(user.id);

      const beforeGame = (await summaryFor(cookie)).body.recommendations;
      const card = beforeGame.find((r) => r.reasonKey === 'questActive');
      assert.equal(card?.key, `quest:${ftm.id}`);
      assert.equal(card.action.route, `/games?view=quests&quest=${ftm.id}`);
      assert.deepEqual(card.params, { quest: ftm.title, progress: 0, goal: ftm.goal });

      const submit = await request('POST', '/api/games/submit', {
        cookie, body: { userId: user.id, gameType: 'term-matching', score: 3, totalQuestions: 5 },
      });
      assert.equal(submit.status, 200, await submit.clone().text());

      const afterGame = (await summaryFor(cookie)).body.recommendations;
      assert.ok(!afterGame.some((r) => r.key === `quest:${ftm.id}`));
      const next = afterGame.find((r) => r.reasonKey === 'questActive');
      assert.ok(next, 'the next open quest gets the card');
      assert.notEqual(next.key, card.key);
    });
  });
});
