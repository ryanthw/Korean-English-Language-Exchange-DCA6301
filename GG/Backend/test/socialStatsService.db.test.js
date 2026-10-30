// DB tests for getSocialStats (task 015, AC1, AC2). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('socialStatsService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let getSocialStats;
  const users = {};
  const created = { chats: [], friendRequests: [] };
  // Monday 2026-10-26, 09:00 in New York (EDT). The week started at 04:00 UTC.
  const at = new Date('2026-10-26T13:00:00Z');
  const WEEK_START = new Date('2026-10-26T04:00:00Z');
  const DAY = 24 * 3600 * 1000;

  const createUser = async (label, fields = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `Soc${label}`,
      lastName: 'Secret-Last-Name',
      ...fields,
    });
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', 'America/New_York'] }
    );
    users[label] = user;
    return user;
  };

  const request = async (from, to, status) => {
    created.friendRequests.push(await db.FriendRequest.create({
      requesterId: from.id, recipientId: to.id,
      pairUser1Id: Math.min(from.id, to.id), pairUser2Id: Math.max(from.id, to.id), status,
    }));
  };

  /** A chat as v5 stores it (the model's ids are strings; the v5 import's columns are INT). */
  const chat = async (sender, receiver) => {
    const c = await db.ChatModel.create({ senderId: String(sender.id), receiverId: String(receiver.id) });
    created.chats.push(c.id);
    return c;
  };

  // Raw insert with bound (UTC) timestamps: model.create would overwrite createdAt.
  const message = (c, sender, createdAt) => db.sequelize.query(
    'INSERT INTO MessageModel (chatId, senderId, text, createdAt, updatedAt) VALUES ($1, $2, $3, $4, $4)',
    { bind: [c.id, sender.id, 'hi', createdAt] }
  );
  const messages = async (n, c, sender, createdAt) => {
    for (let i = 0; i < n; i += 1) await message(c, sender, createdAt);
  };

  const calls = (user, activityDate, callsCompleted) => db.sequelize.query(
    'INSERT INTO UserDailyActivity (userId, activityDate, callsCompleted) VALUES (?, ?, ?)',
    { replacements: [user.id, activityDate, callsCompleted] }
  );

  /** One row of a hand-written check query. */
  const sql = async (query, bind) => (await db.sequelize.query(query, { bind, type: db.Sequelize.QueryTypes.SELECT }))[0];

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ getSocialStats } = await import('../src/Service/socialStatsService.js'));

    for (const label of ['me', 'ben', 'cal', 'dan', 'eve', 'newbie', 'lonely', 'tie', 'p1', 'p2', 'sunday']) await createUser(label);
    await createUser('ana', { profileImage: '/uploads/ana.png' });

    // friends: accepted either way counts; pending / rejected / removed and other pairs don't.
    await request(users.me, users.ana, 'accepted');
    await request(users.ben, users.me, 'accepted');
    await request(users.me, users.cal, 'pending');
    await request(users.dan, users.me, 'rejected');
    await request(users.eve, users.me, 'removed');
    await request(users.ana, users.ben, 'accepted');

    // Messages. Two chats for the same pair (v5 can create both directions).
    const meAna = await chat(users.me, users.ana);
    const anaMe = await chat(users.ana, users.me);
    const meBen = await chat(users.me, users.ben);
    await message(meAna, users.me, new Date('2026-10-26T03:30:00Z')); // Sunday 23:30 EDT: last week
    await message(meAna, users.me, new Date('2026-10-26T04:30:00Z')); // Monday 00:30 EDT: this week
    await message(meAna, users.ana, new Date('2026-10-26T05:00:00Z')); // received: not "sent"
    await messages(2, anaMe, users.ana, new Date('2026-10-22T15:00:00Z'));
    await message(anaMe, users.me, new Date('2026-10-23T15:00:00Z'));
    await message(meBen, users.me, new Date('2026-10-26T12:00:00Z')); // this week
    await messages(3, meBen, users.ben, new Date('2026-10-24T15:00:00Z'));
    await messages(10, meBen, users.ben, new Date(at.getTime() - 31 * DAY)); // outside the 30 days
    // eve was unfriended ('removed'): the most messages, but not a friend now.
    await messages(10, await chat(users.eve, users.me), users.eve, new Date('2026-10-24T15:00:00Z'));
    // ana: 6 messages in 30 days across both chats; ben: 4 (14 counting the old ones); eve: 10.

    // calls: last Sunday's row is excluded; Monday's and a future-dated row count.
    await calls(users.me, '2026-10-25', 4);
    await calls(users.me, '2026-10-26', 2);
    await calls(users.me, '2026-10-27', 1);

    // lonely: only a chat with themselves. (A chat with a deleted account can't exist in the
    // v5 import: ChatModel's FKs block the delete. The service's join to useraccount covers
    // a schema.mysql.sql database, which has no such FK.)
    const self = await chat(users.lonely, users.lonely);
    await messages(5, self, users.lonely, new Date('2026-10-25T12:00:00Z'));

    // sunday: one message, Sunday 23:30 EDT.
    await message(await chat(users.sunday, users.eve), users.sunday, new Date('2026-10-26T03:30:00Z'));

    // tie: 2 messages each with p1 and p2 (both friends); p2's latest is more recent.
    await request(users.tie, users.p1, 'accepted');
    await request(users.p2, users.tie, 'accepted');
    const tp1 = await chat(users.tie, users.p1);
    const tp2 = await chat(users.p2, users.tie);
    await messages(2, tp1, users.p1, new Date('2026-10-20T12:00:00Z'));
    await messages(2, tp2, users.tie, new Date('2026-10-21T12:00:00Z'));
  });

  after(async () => {
    if (!db) return;
    const ids = Object.values(users).map((u) => u.id);
    if (created.chats.length) {
      // The v5 import's FKs don't cascade, so messages go first.
      await db.MessageModel.destroy({ where: { chatId: created.chats } });
      await db.ChatModel.destroy({ where: { id: created.chats } });
    }
    if (created.friendRequests.length) await db.FriendRequest.destroy({ where: { id: created.friendRequests.map((r) => r.id) } });
    if (ids.length) {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] });
      await db.UserAccount.destroy({ where: { id: ids } }); // cascades to UserDailyActivity
    }
    await db.sequelize.close();
  });

  test('seeded user: every count matches the expected values and hand-written SQL (AC1)', async () => {
    const s = await getSocialStats(users.me.id, { at });
    assert.deepEqual(s, {
      friends: 2,
      messagesThisWeek: 2,
      callsAndMeetingsThisWeek: 3,
      mostActivePartner: { id: users.ana.id, firstName: 'Socana', photo: '/uploads/ana.png' },
    });

    const me = users.me.id;
    const friends = await sql(
      "SELECT COUNT(*) AS n FROM FriendRequest WHERE status = 'accepted' AND (requesterId = $1 OR recipientId = $1)", [me]);
    const sent = await sql('SELECT COUNT(*) AS n FROM MessageModel WHERE senderId = $1 AND createdAt >= $2', [me, WEEK_START]);
    const callSum = await sql(
      "SELECT COALESCE(SUM(callsCompleted), 0) AS n FROM UserDailyActivity WHERE userId = $1 AND activityDate >= '2026-10-26'", [me]);
    assert.equal(s.friends, Number(friends.n));
    assert.equal(s.messagesThisWeek, Number(sent.n));
    assert.equal(s.callsAndMeetingsThisWeek, Number(callSum.n));
  });

  test('a message sent Sunday 23:30 local is not counted on Monday (AC1)', async () => {
    // sunday's only message: Sunday 23:30 EDT.
    assert.equal((await getSocialStats(users.sunday.id, { at: new Date('2026-10-26T04:15:00Z') })).messagesThisWeek, 0); // Mon 00:15
    assert.equal((await getSocialStats(users.sunday.id, { at })).messagesThisWeek, 0); // Mon 09:00
    assert.equal((await getSocialStats(users.sunday.id, { at: new Date('2026-10-26T03:45:00Z') })).messagesThisWeek, 1); // Sun 23:45
  });

  test('most active partner counts both directions across all chats, last 30 days only', async () => {
    // Without the 30-day window ben (14) would beat ana (6).
    assert.equal((await getSocialStats(users.me.id, { at })).mostActivePartner.id, users.ana.id);
    // 40 days later nothing is in the window.
    const later = await getSocialStats(users.me.id, { at: new Date(at.getTime() + 40 * DAY) });
    assert.equal(later.mostActivePartner, null);
  });

  test('ties go to the most recent conversation, then the lower id (D3)', async () => {
    assert.equal((await getSocialStats(users.tie.id, { at })).mostActivePartner.id, users.p2.id);
    // From p1's side: only tie, so tie.
    assert.equal((await getSocialStats(users.p1.id, { at })).mostActivePartner.id, users.tie.id);
  });

  test('a partner who is no longer a friend is skipped (task 017 review)', async () => {
    // eve (10 messages, 'removed') would beat ana (6); /chat/{id} can't open a chat with her.
    assert.equal((await getSocialStats(users.me.id, { at })).mostActivePartner.id, users.ana.id);
    // From eve's side: me isn't a friend either, and sunday never was.
    assert.equal((await getSocialStats(users.eve.id, { at })).mostActivePartner, null);
  });

  test('a chat with oneself is skipped (D4)', async () => {
    const s = await getSocialStats(users.lonely.id, { at });
    assert.equal(s.mostActivePartner, null);
    assert.equal(s.messagesThisWeek, 0); // sent Sunday, before this week
  });

  test('mostActivePartner has only id, firstName and photo (AC2)', async () => {
    const { mostActivePartner } = await getSocialStats(users.me.id, { at });
    assert.deepEqual(Object.keys(mostActivePartner).sort(), ['firstName', 'id', 'photo']);
    const json = JSON.stringify(mostActivePartner);
    for (const secret of ['Secret-Last-Name', '@example.com']) assert.ok(!json.includes(secret));
  });

  test('a user with no friends, messages or activity gets the empty shape (AC2)', async () => {
    assert.deepEqual(await getSocialStats(users.newbie.id, { at }), {
      friends: 0, messagesThisWeek: 0, callsAndMeetingsThisWeek: 0, mostActivePartner: null,
    });
  });

  test("another user's stats are their own", async () => {
    const s = await getSocialStats(users.ana.id, { at });
    assert.equal(s.friends, 2); // me and ben
    assert.equal(s.messagesThisWeek, 1); // her Monday 05:00 UTC message
    assert.equal(s.callsAndMeetingsThisWeek, 0);
    assert.equal(s.mostActivePartner.id, users.me.id);
  });

  test('a fixed number of queries (5), whatever the data', async () => {
    const original = db.sequelize.options.logging;
    let n = 0;
    db.sequelize.options.logging = () => { n += 1; };
    try {
      await getSocialStats(users.me.id, { at });
    } finally {
      db.sequelize.options.logging = original;
    }
    assert.equal(n, 5);
  });
});
