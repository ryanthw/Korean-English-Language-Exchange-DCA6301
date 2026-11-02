// HTTP tests for the activity feed (task 022, D6KELE-49): each writer route creates exactly one
// event for the right recipient (AC1), a failing event never fails the action (AC2), and
// POST /api/dashboard/activity/read (AC3). The 401/400 cases need no database; the rest run
// only when DB_HOST is set. (The AI Assistant's meeting tool: scheduleMeetingActivity.test.js.)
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
const { assertSummaryShape } = await import('./dashboardContract.js');

describe('activity feed (HTTP)', () => {
  const store = new session.MemoryStore();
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
    fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  before(async () => {
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    // The DB suite closes the connections itself (it needs them in its own `after`).
    if (!hasDb) {
      await db.sequelize.close().catch(() => {});
      await Promise.resolve(pool?.end?.()).catch(() => {});
    }
  });

  describe('POST /api/dashboard/activity/read without a database', () => {
    test('401 without a session', async () => {
      const res = await request('POST', '/api/dashboard/activity/read', { body: { ids: [1] } });
      assert.equal(res.status, 401);
    });

    test('400 VALIDATION_ERROR for a missing, empty, too long or non-integer ids list', async () => {
      const cookie = await seedSession(999999999);
      const bodies = [{}, { ids: [] }, { ids: 'x' }, { ids: [1, '2'] }, { ids: [0] }, { ids: [1.5] },
        { ids: Array.from({ length: 51 }, (_, i) => i + 1) }];
      for (const body of bodies) {
        const res = await request('POST', '/api/dashboard/activity/read', { cookie, body });
        assert.equal(res.status, 400, JSON.stringify(body));
        assert.equal((await res.json()).code, 'VALIDATION_ERROR');
      }
    });
  });

  describe('with a database', { skip: !hasDb && 'DB_HOST not set' }, () => {
    const created = [];
    const createdTables = [];
    let alice; // the actor in most tests
    let bob; // the recipient
    let carol; // friend-request recipient and team member
    let team;
    let badge;
    const quests = [];
    const gameType = `test-${crypto.randomUUID().slice(0, 8)}`; // matches only this file's quests
    const cookies = {};

    const createUser = async (firstName) => {
      const user = await db.UserAccount.create({
        email: `test+${crypto.randomUUID()}@example.com`, firstName, lastName: 'Activity',
      });
      created.push(user.id);
      // A complete profile: friend requests need one, and FriendsModel / MeetingModel FKs point at UserProfile.
      await db.sequelize.query(
        `INSERT INTO UserProfile (id, native_language, target_language, target_language_proficiency, age, gender, profession, default_time_zone, createdAt, updatedAt)
         VALUES (?, 'English', 'Korean', 'Beginner', 30, 'Other', 'Student', 'UTC', NOW(), NOW())`,
        { replacements: [user.id] }
      );
      cookies[user.id] = await seedSession(user.id);
      return user;
    };

    const makeFriends = (u1, u2) => db.sequelize.query(
      // The v5 import's FriendsModel has no timestamp columns (status defaults to 'accepted').
      'INSERT INTO FriendsModel (user1_ID, user2_ID) VALUES (?, ?)',
      { replacements: [Math.min(u1.id, u2.id), Math.max(u1.id, u2.id)] }
    );

    /** Feed rows for one recipient, optionally narrowed (raw rows, oldest first). */
    const eventsFor = (user, where = {}) =>
      db.ActivityEvent.findAll({ where: { recipientId: user.id, ...where }, order: [['id', 'ASC']], raw: true });

    /** PostcardModel / PostcardRecentMediaModel have no migration (development.md → Known issues). */
    const ensureTable = async (model) => {
      const tables = (await db.sequelize.getQueryInterface().showAllTables()).map((t) => String(t.tableName ?? t).toLowerCase());
      if (!tables.includes(model.getTableName().toLowerCase())) {
        await model.sync();
        createdTables.push(model);
      }
    };

    before(async () => {
      alice = await createUser('Alice');
      bob = await createUser('Bob');
      carol = await createUser('Carol');
      await makeFriends(alice, bob);
      await ensureTable(db.PostcardModel);
      await ensureTable(db.PostcardRecentMediaModel);

      team = await db.Team.create({
        name: `Test team ${crypto.randomUUID().slice(0, 8)}`,
        inviteCode: crypto.randomUUID().slice(0, 8),
        ownerID: alice.id,
      });
      await db.TeamMember.create({ teamId: team.id, userId: alice.id, role: 'owner' });

      badge = await db.Badge.create({
        name: `Test badge ${crypto.randomUUID().slice(0, 8)}`, description: 'test', icon: '🧪',
        category: 'games', tier: 'bronze', criteriaType: 'games_played', criteriaValue: 0, isActive: true,
      });
      for (const type of ['individual', 'team']) {
        quests.push(await db.Quest.create({
          title: `Test ${type} quest`, description: 'test', type, gameType, goal: 1, xpReward: 5, resetType: 'permanent',
        }));
      }
    });

    after(async () => {
      const { Op } = db.Sequelize;
      const either = (a, b) => ({ [Op.or]: [{ [a]: created }, { [b]: created }] });
      const chats = await db.ChatModel.findAll({
        where: { [Op.or]: [{ senderId: created.map(String) }, { receiverId: created.map(String) }] }, attributes: ['id'], raw: true,
      });
      if (chats.length) {
        await db.MessageModel.destroy({ where: { chatId: chats.map((c) => c.id) } });
        await db.ChatModel.destroy({ where: { id: chats.map((c) => c.id) } });
      }
      for (const model of createdTables) await model.drop();
      if (!createdTables.includes(db.PostcardModel)) await db.PostcardModel.destroy({ where: either('senderId', 'receiverId') });
      if (!createdTables.includes(db.PostcardRecentMediaModel)) await db.PostcardRecentMediaModel.destroy({ where: { userId: created } });
      await db.Challenge.destroy({ where: either('challengerId', 'challengedId') });
      await db.FriendRequest.destroy({ where: either('requesterId', 'recipientId') });
      await db.Meeting.destroy({ where: either('user1_id', 'user2_id') });
      if (team) {
        await db.TeamInvite.destroy({ where: { teamId: team.id } });
        await db.TeamQuestProgress.destroy({ where: { teamId: team.id } });
        await db.TeamMember.destroy({ where: { teamId: team.id } });
        await db.Team.destroy({ where: { id: team.id } });
      }
      const questIds = quests.map((q) => q.id);
      if (questIds.length) {
        await db.UserQuestProgress.destroy({ where: { questId: questIds } });
        await db.Quest.destroy({ where: { id: questIds } });
      }
      await db.UserBadge.destroy({ where: { userId: created } });
      if (badge) await db.Badge.destroy({ where: { id: badge.id } });
      for (const model of ['GameSession', 'UserQuestProgress', 'UserDailyActivity']) {
        if (db[model]) await db[model].destroy({ where: { userId: created } });
      }
      await db.sequelize.query('DELETE FROM FriendsModel WHERE user1_ID IN (?) OR user2_ID IN (?)', { replacements: [created, created] });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } }); // cascades to ActivityEvent
      await db.sequelize.close().catch(() => {});
      await Promise.resolve(pool?.end?.()).catch(() => {});
    });

    test('message → one event for the other participant', async () => {
      const chat = await db.ChatModel.create({ senderId: String(alice.id), receiverId: String(bob.id) });
      const res = await request('POST', '/api/v1/messages', {
        cookie: cookies[alice.id], body: { chatId: chat.id, senderId: alice.id, text: `  Hello\nBob ${'!'.repeat(150)}` },
      });
      assert.equal(res.status, 200);
      const { messageData } = await res.json();
      const events = await eventsFor(bob, { eventType: 'message' });
      assert.equal(events.length, 1);
      assert.equal(events[0].actorId, alice.id);
      assert.equal(events[0].entityType, 'message');
      assert.equal(events[0].entityId, messageData.id);
      assert.equal(Array.from(events[0].previewText).length, 120);
      assert.ok(events[0].previewText.startsWith('Hello Bob !'));
      assert.equal((await eventsFor(alice, { eventType: 'message' })).length, 0, 'none for the sender');
    });

    test('postcard → one event for the receiver', async () => {
      const res = await request('POST', '/api/v1/postcards', {
        cookie: cookies[alice.id], body: { senderId: alice.id, receiverId: bob.id, message: 'From Atlanta' },
      });
      assert.equal(res.status, 201);
      const { postcardData } = await res.json();
      const events = await eventsFor(bob, { eventType: 'postcard' });
      assert.equal(events.length, 1);
      assert.deepEqual([events[0].actorId, events[0].entityType, events[0].entityId, events[0].previewText],
        [alice.id, 'postcard', postcardData.id, 'From Atlanta']);
    });

    test('friend request → one event; a duplicate (409) adds none', async () => {
      const send = () => request('POST', '/api/v1/addTrueFriend', {
        cookie: cookies[alice.id], body: { userId1: alice.id, userId2: carol.id },
      });
      assert.equal((await send()).status, 201);
      assert.equal((await send()).status, 409);
      const events = await eventsFor(carol, { eventType: 'friend_request' });
      assert.equal(events.length, 1);
      const row = await db.FriendRequest.findOne({ where: { requesterId: alice.id, recipientId: carol.id }, raw: true });
      assert.deepEqual([events[0].actorId, events[0].entityType, events[0].entityId, events[0].previewText],
        [alice.id, 'friendRequest', row.id, '']);
    });

    test('challenge → one event with the game type as preview', async () => {
      const res = await request('POST', '/api/challenges', {
        cookie: cookies[alice.id], body: { challengerId: alice.id, challengedId: bob.id, gameType: 'term-matching' },
      });
      assert.equal(res.status, 201);
      const { challenge } = await res.json();
      const events = await eventsFor(bob, { eventType: 'challenge' });
      assert.equal(events.length, 1);
      assert.deepEqual([events[0].actorId, events[0].entityType, events[0].entityId, events[0].previewText],
        [alice.id, 'challenge', challenge.id, 'term-matching']);
    });

    test('team invite → one event; re-sending a pending invite adds none; a declined one sent again adds one (D6)', async () => {
      const send = () => request('POST', '/api/teams/send-invite', {
        cookie: cookies[alice.id], body: { inviterId: alice.id, inviteeId: bob.id },
      });
      assert.equal((await send()).status, 201);
      assert.equal((await send()).status, 201);
      let events = await eventsFor(bob, { eventType: 'team_invite' });
      assert.equal(events.length, 1);
      const invite = await db.TeamInvite.findOne({ where: { teamId: team.id, inviteeId: bob.id } });
      assert.deepEqual([events[0].actorId, events[0].entityType, events[0].entityId, events[0].previewText],
        [alice.id, 'teamInvite', invite.id, team.name]);

      await invite.update({ status: 'declined' });
      assert.equal((await send()).status, 201);
      events = await eventsFor(bob, { eventType: 'team_invite' });
      assert.equal(events.length, 2);
    });

    test('meeting → one event for the other participant', async () => {
      const res = await request('POST', '/api/v1/createMeeting', {
        cookie: cookies[alice.id],
        body: { user1_id: alice.id, user2_id: bob.id, day_of_week: 'Tuesday', start_time: '10:00', end_time: '11:00', topic: 'Small talk' },
      });
      assert.equal(res.status, 201);
      const { id } = await res.json();
      const events = await eventsFor(bob, { eventType: 'meeting' });
      assert.equal(events.length, 1);
      assert.deepEqual([events[0].actorId, events[0].entityType, events[0].entityId], [alice.id, 'meeting', id]);
      assert.ok(['Small talk', ''].includes(events[0].previewText)); // '' on a DB without the topic column
      assert.equal((await eventsFor(alice, { eventType: 'meeting' })).length, 0);
    });

    test('badge earned → one system event per new badge', async () => {
      const res = await request('POST', `/api/badges/user/${bob.id}/check`, { cookie: cookies[bob.id] });
      assert.equal(res.status, 200);
      const { newBadges } = await res.json();
      assert.ok(newBadges.some((b) => b.id === badge.id));
      const events = await eventsFor(bob, { eventType: 'badge_earned' });
      assert.deepEqual(events.map((e) => e.entityId).sort(), newBadges.map((b) => b.id).sort());
      const mine = events.find((e) => e.entityId === badge.id);
      assert.deepEqual([mine.actorId, mine.entityType, mine.previewText], [null, 'badge', badge.name]);

      // Already earned: checking again adds nothing.
      await request('POST', `/api/badges/user/${bob.id}/check`, { cookie: cookies[bob.id] });
      assert.equal((await eventsFor(bob, { eventType: 'badge_earned' })).length, events.length);
    });

    test('individual quest completed → one system event, once', async () => {
      const send = () => request('POST', '/api/quests/user/increment', { cookie: cookies[alice.id], body: { userId: alice.id, gameType } });
      assert.equal((await send()).status, 200);
      await send(); // permanent and already completed
      const events = await eventsFor(alice, { eventType: 'quest_completed', entityId: quests[0].id });
      assert.equal(events.length, 1);
      assert.deepEqual([events[0].actorId, events[0].entityType, events[0].previewText], [null, 'quest', quests[0].title]);
    });

    test('team quest completed → one event for every current member (D2)', async () => {
      await db.TeamMember.create({ teamId: team.id, userId: carol.id, role: 'member' });
      const res = await request('POST', '/api/quests/team/increment', { cookie: cookies[alice.id], body: { userId: alice.id, gameType } });
      assert.equal(res.status, 200);
      for (const member of [alice, carol]) {
        assert.equal((await eventsFor(member, { eventType: 'quest_completed', entityId: quests[1].id })).length, 1, member.firstName);
      }
      assert.equal((await eventsFor(bob, { eventType: 'quest_completed', entityId: quests[1].id })).length, 0);
    });

    test('a failing event insert never fails the action (AC2)', async (t) => {
      t.mock.method(console, 'error', () => {});
      t.mock.method(db.ActivityEvent, 'create', async () => { throw new Error('ActivityEvent down'); });
      t.mock.method(db.ActivityEvent, 'bulkCreate', async () => { throw new Error('ActivityEvent down'); });
      const before = await db.ActivityEvent.count({ where: { recipientId: created } });

      const chat = await db.ChatModel.create({ senderId: String(bob.id), receiverId: String(alice.id) });
      const message = await request('POST', '/api/v1/messages', { cookie: cookies[bob.id], body: { chatId: chat.id, senderId: bob.id, text: 'still sent' } });
      assert.equal(message.status, 200);
      assert.equal(await db.MessageModel.count({ where: { chatId: chat.id } }), 1);

      const challenge = await request('POST', '/api/challenges', {
        cookie: cookies[bob.id], body: { challengerId: bob.id, challengedId: alice.id, gameType: 'grammar-quiz' },
      });
      assert.equal(challenge.status, 201);

      const meeting = await request('POST', '/api/v1/createMeeting', {
        cookie: cookies[bob.id], body: { user1_id: bob.id, user2_id: alice.id, day_of_week: 'Thursday', start_time: '15:00', end_time: '16:00' },
      });
      assert.equal(meeting.status, 201);

      const friend = await request('POST', '/api/v1/addTrueFriend', { cookie: cookies[bob.id], body: { userId1: bob.id, userId2: carol.id } });
      assert.equal(friend.status, 201);

      assert.equal(await db.ActivityEvent.count({ where: { recipientId: created } }), before);
    });

    test("read: 204 marks only the caller's ids; the summary feed shows them read (AC3)", async () => {
      const [bobs] = await eventsFor(bob);
      const [alices] = await eventsFor(alice);
      const res = await request('POST', '/api/dashboard/activity/read', { cookie: cookies[bob.id], body: { ids: [bobs.id, alices.id] } });
      assert.equal(res.status, 204);
      assert.equal((await db.ActivityEvent.findByPk(bobs.id)).isRead, true);
      assert.equal((await db.ActivityEvent.findByPk(alices.id)).isRead, false, "Alice's event is untouched");

      const summary = await request('GET', '/api/dashboard/summary', { cookie: cookies[bob.id] });
      assert.equal(summary.status, 200);
      const body = await summary.json();
      assertSummaryShape(body);
      const total = await db.ActivityEvent.count({ where: { recipientId: bob.id } });
      assert.equal(body.activity.length, Math.min(total, 20));
      // Newest first: createdAt descending, then id descending (same zone, so the strings compare).
      for (let i = 1; i < body.activity.length; i++) {
        const [prev, item] = [body.activity[i - 1], body.activity[i]];
        assert.ok(prev.createdAt > item.createdAt || (prev.createdAt === item.createdAt && prev.id > item.id), `order at ${i}`);
      }
      assert.equal(body.activity.find((item) => item.id === bobs.id)?.isRead ?? true, true);
      assert.ok(body.activity.some((item) => item.actor?.id === alice.id && item.actor.firstName === 'Alice'));
    });
  });
});
