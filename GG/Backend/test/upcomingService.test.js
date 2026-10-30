import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import {
  MEETING_LIMIT,
  PENDING_ITEM_LIMIT,
  CHALLENGE_EXPIRY_MS,
  CALL_RING_TIMEOUT_MS,
  emptyUpcoming,
  toPublicUser,
  shapeMeetings,
  shapePending,
  getUpcoming,
} from '../src/Service/upcomingService.js';

// Wednesday 2026-10-21, 12:00 in New York.
const at = new Date('2026-10-21T16:00:00Z');
const NY = 'America/New_York';
const ME = 1;

const meeting = (id, user1_id, user2_id, day_of_week, start_time, end_time, topic = null) => ({
  id, user1_id, user2_id, day_of_week, start_time, end_time, topic,
});

const users = (...rows) => new Map(rows.map((row) => [row.id, toPublicUser(row)]));
const minji = { id: 31, firstName: 'Minji', profileImage: '/uploads/minji.png', email: 'minji@example.com' };
const jisoo = { id: 32, firstName: 'Jisoo', profileImage: '' };

describe('toPublicUser', () => {
  test('keeps only id, firstName and photo', () => {
    assert.deepEqual(toPublicUser(minji), { id: 31, firstName: 'Minji', photo: '/uploads/minji.png' });
  });

  test('an empty profileImage is a null photo', () => {
    assert.equal(toPublicUser(jisoo).photo, null);
  });
});

describe('shapeMeetings', () => {
  test('the partner is the other participant, whether the viewer created the meeting or not', () => {
    const result = shapeMeetings({
      viewerId: ME,
      timeZone: NY,
      meetings: [
        meeting(10, ME, 31, 'Friday', '19:00:00', '20:00:00', 'Language exchange'),
        meeting(11, 32, ME, 'Thursday', '09:00:00', '09:30:00'),
      ],
      usersById: users(minji, jisoo),
    }, at);
    assert.deepEqual(result, [
      { id: 11, partner: { id: 32, firstName: 'Jisoo', photo: null },
        startsAt: '2026-10-22T09:00:00-04:00', endsAt: '2026-10-22T09:30:00-04:00', topic: null },
      { id: 10, partner: { id: 31, firstName: 'Minji', photo: '/uploads/minji.png' },
        startsAt: '2026-10-23T19:00:00-04:00', endsAt: '2026-10-23T20:00:00-04:00', topic: 'Language exchange' },
    ]);
    assert.ok(!JSON.stringify(result).includes('email'));
  });

  test('DST: a meeting that has just ended shows next week even when the clocks go back in between', () => {
    // Monday 2026-10-26, 20:30 in New York. DST ends Sunday 11-01, so next Monday 19:00 (EST)
    // is 7 days + 30 min away in real time, which an elapsed-time filter would have dropped.
    const monday = [meeting(40, ME, 31, 'Monday', '19:00:00', '20:00:00')];
    const result = shapeMeetings({ viewerId: ME, timeZone: NY, meetings: monday, usersById: users(minji) },
      new Date('2026-10-27T00:30:00Z'));
    assert.equal(result.length, 1);
    assert.equal(result[0].startsAt, '2026-11-02T19:00:00-05:00');
    // A week earlier (no clock change in between) it was there too.
    const before = shapeMeetings({ viewerId: ME, timeZone: NY, meetings: monday, usersById: users(minji) },
      new Date('2026-10-20T00:30:00Z'));
    assert.equal(before[0].startsAt, '2026-10-26T19:00:00-04:00');
  });

  test(`soonest first, at most ${MEETING_LIMIT}`, () => {
    const days = ['Tuesday', 'Monday', 'Sunday', 'Saturday', 'Friday', 'Thursday', 'Wednesday'];
    const meetings = days.map((day, i) => meeting(20 + i, ME, 31, day, '18:00', '19:00'));
    const result = shapeMeetings({ viewerId: ME, timeZone: NY, meetings, usersById: users(minji) }, at);
    assert.equal(result.length, MEETING_LIMIT);
    assert.deepEqual(result.map((m) => m.startsAt.slice(0, 10)), [
      '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25',
    ]);
  });

  test('a meeting in progress is kept until it ends', () => {
    const meetings = [meeting(1, ME, 31, 'Wednesday', '11:30', '12:30')];
    const [result] = shapeMeetings({ viewerId: ME, timeZone: NY, meetings, usersById: users(minji) }, at);
    assert.equal(result.startsAt, '2026-10-21T11:30:00-04:00');
    assert.equal(result.endsAt, '2026-10-21T12:30:00-04:00');
    const [over] = shapeMeetings({ viewerId: ME, timeZone: NY, meetings, usersById: users(minji) },
      new Date('2026-10-21T16:30:00Z'));
    assert.equal(over.startsAt, '2026-10-28T11:30:00-04:00');
  });

  test('unparseable slots and missing partner accounts are skipped', () => {
    const result = shapeMeetings({
      viewerId: ME,
      timeZone: NY,
      meetings: [
        meeting(1, ME, 31, 'Someday', '18:00', '19:00'),
        meeting(2, ME, 31, 'Friday', 'later', '19:00'),
        meeting(3, ME, 99, 'Friday', '18:00', '19:00'), // partner account deleted
        meeting(4, ME, 31, 'Friday', '18:00', '19:00'),
      ],
      usersById: users(minji),
    }, at);
    assert.deepEqual(result.map((m) => m.id), [4]);
  });

  test('a blank topic is null; topic is trimmed', () => {
    const result = shapeMeetings({
      viewerId: ME,
      timeZone: NY,
      meetings: [meeting(1, ME, 31, 'Friday', '18:00', '19:00', '  '), meeting(2, ME, 31, 'Saturday', '18:00', '19:00', ' Chat ')],
      usersById: users(minji),
    }, at);
    assert.deepEqual(result.map((m) => m.topic), [null, 'Chat']);
  });

  test('ids from MySQL as strings still find the partner', () => {
    const [result] = shapeMeetings({
      viewerId: ME, timeZone: NY, meetings: [meeting('7', String(ME), '31', 'Friday', '18:00', '19:00')], usersById: users(minji),
    }, at);
    assert.equal(result.id, 7);
    assert.equal(result.partner.id, 31);
  });

  test('no zone means UTC', () => {
    const [result] = shapeMeetings({
      viewerId: ME, timeZone: undefined, meetings: [meeting(1, ME, 31, 'Friday', '18:00', '19:00')], usersById: users(minji),
    }, at);
    assert.equal(result.startsAt, '2026-10-23T18:00:00+00:00');
  });
});

const none = { count: 0, rows: [] };
const dated = (iso) => new Date(iso);

describe('shapePending', () => {
  const base = { timeZone: NY, friendRequests: none, challenges: none, teamInvites: none, callInvites: 0 };

  test('no pending items is the empty shape', () => {
    assert.deepEqual(shapePending({ ...base, usersById: new Map() }), emptyUpcoming().pending);
  });

  test('merges the three types newest first, with the sender and a per-type detail', () => {
    const pending = shapePending({
      ...base,
      friendRequests: { count: 1, rows: [{ id: 5, requesterId: 31, createdAt: dated('2026-10-21T10:00:00Z') }] },
      challenges: { count: 1, rows: [{ id: 6, challengerId: 32, gameType: 'term-matching', createdAt: dated('2026-10-21T15:00:00Z') }] },
      teamInvites: { count: 1, rows: [{ id: 7, inviterId: 31, Team: { name: 'Seoul Squad' }, createdAt: dated('2026-10-20T15:00:00Z') }] },
      callInvites: 2,
      usersById: users(minji, jisoo),
    });
    assert.deepEqual(pending, {
      friendRequests: 1,
      challenges: 1,
      teamInvites: 1,
      callInvites: 2,
      items: [
        { type: 'challenge', id: 6, from: { id: 32, firstName: 'Jisoo', photo: null },
          detail: 'term-matching', createdAt: '2026-10-21T11:00:00-04:00' },
        { type: 'friendRequest', id: 5, from: { id: 31, firstName: 'Minji', photo: '/uploads/minji.png' },
          detail: null, createdAt: '2026-10-21T06:00:00-04:00' },
        { type: 'teamInvite', id: 7, from: { id: 31, firstName: 'Minji', photo: '/uploads/minji.png' },
          detail: 'Seoul Squad', createdAt: '2026-10-20T11:00:00-04:00' },
      ],
    });
    assert.ok(!JSON.stringify(pending).includes('email'));
  });

  test(`counts are full counts; items are capped at ${PENDING_ITEM_LIMIT}`, () => {
    const rows = Array.from({ length: PENDING_ITEM_LIMIT }, (_, i) => ({
      id: i + 1, requesterId: 31, createdAt: dated(`2026-10-${String(10 + i).padStart(2, '0')}T12:00:00Z`),
    }));
    const challenges = { count: 3, rows: [{ id: 99, challengerId: 32, gameType: 'grammar-quiz', createdAt: dated('2026-10-21T12:00:00Z') }] };
    const pending = shapePending({ ...base, friendRequests: { count: 12, rows }, challenges, usersById: users(minji, jisoo) });
    assert.equal(pending.friendRequests, 12);
    assert.equal(pending.challenges, 3);
    assert.equal(pending.items.length, PENDING_ITEM_LIMIT);
    assert.deepEqual(pending.items.slice(0, 2).map((i) => [i.type, i.id]), [['challenge', 99], ['friendRequest', 10]]);
  });

  test('a missing sender account or team name: item left out / detail null, counts unchanged', () => {
    const pending = shapePending({
      ...base,
      friendRequests: { count: 1, rows: [{ id: 5, requesterId: 99, createdAt: dated('2026-10-21T10:00:00Z') }] },
      teamInvites: { count: 1, rows: [{ id: 7, inviterId: 31, Team: { name: null }, createdAt: dated('2026-10-20T15:00:00Z') }] },
      usersById: users(minji),
    });
    assert.equal(pending.friendRequests, 1);
    assert.deepEqual(pending.items.map((i) => [i.type, i.detail]), [['teamInvite', null]]);
  });
});

describe('getUpcoming (models stubbed)', () => {
  const stub = (t, {
    profile = { default_time_zone: NY }, meetings = [], accounts = [],
    friendRequests = none, challenges = none, teamInvites = none, callInvites = 0,
  } = {}) => {
    const calls = [];
    const track = (name, value) => async (...args) => {
      calls.push({ name, args });
      if (value instanceof Error) throw value;
      return value;
    };
    t.mock.method(db.UserProfile, 'findByPk', track('UserProfile.findByPk', profile));
    t.mock.method(db.Meeting, 'findAll', track('Meeting.findAll', meetings));
    t.mock.method(db.UserAccount, 'findAll', track('UserAccount.findAll', accounts));
    t.mock.method(db.FriendRequest, 'findAndCountAll', track('FriendRequest.findAndCountAll', friendRequests));
    t.mock.method(db.Challenge, 'findAndCountAll', track('Challenge.findAndCountAll', challenges));
    t.mock.method(db.TeamInvite, 'findAndCountAll', track('TeamInvite.findAndCountAll', teamInvites));
    t.mock.method(db.VideoCallInvite, 'count', track('VideoCallInvite.count', callInvites));
    return calls;
  };
  const whereOf = (calls, name) => calls.find((c) => c.name === name).args[0].where;

  test('a user with nothing upcoming or no profile gets the empty shape, with no user query', async (t) => {
    const calls = stub(t, { profile: null });
    assert.deepEqual(await getUpcoming(ME, { at }), emptyUpcoming());
    assert.equal(calls.length, 6);
    assert.ok(!calls.some((c) => c.name === 'UserAccount.findAll'));
  });

  test('one user query for every partner and sender, reading only PublicUser columns', async (t) => {
    const meetings = Array.from({ length: 10 }, (_, i) => meeting(i + 1, ME, 31 + (i % 2), 'Friday', `1${i}:00`, `1${i}:30`));
    const friendRequests = { count: 1, rows: [{ id: 5, requesterId: 33, createdAt: dated('2026-10-21T10:00:00Z') }] };
    const calls = stub(t, { meetings, friendRequests, accounts: [minji, jisoo, { id: 33, firstName: 'Hana' }] });
    const result = await getUpcoming(ME, { at });
    assert.equal(result.meetings.length, MEETING_LIMIT);
    assert.equal(result.pending.items[0].from.firstName, 'Hana');
    // 7 calls whatever the row count; each findAndCountAll is 2 SQL queries, so 10 in total.
    assert.equal(calls.length, 7);
    const userQuery = calls.find((c) => c.name === 'UserAccount.findAll').args[0];
    assert.deepEqual(userQuery.attributes, ['id', 'firstName', 'profileImage']);
    assert.deepEqual(userQuery.where.id.sort(), [31, 32, 33]);
    assert.ok(!JSON.stringify(result).includes('email'));
  });

  test('pending lookups are incoming-only and skip stale challenges and rings', async (t) => {
    const calls = stub(t);
    await getUpcoming(ME, { at });
    const { Op } = db.Sequelize;
    assert.deepEqual(whereOf(calls, 'FriendRequest.findAndCountAll'), { recipientId: ME, status: 'pending' });
    assert.deepEqual(whereOf(calls, 'TeamInvite.findAndCountAll'), { inviteeId: ME, status: 'pending' });
    const challenge = whereOf(calls, 'Challenge.findAndCountAll');
    assert.equal(challenge.challengedId, ME);
    assert.equal(challenge.status, 'pending');
    assert.equal(challenge.createdAt[Op.gte].getTime(), at.getTime() - CHALLENGE_EXPIRY_MS);
    const call = whereOf(calls, 'VideoCallInvite.count');
    assert.equal(call.calleeId, ME);
    assert.equal(call.status, 'ringing');
    assert.equal(call.createdAt[Op.gte].getTime(), at.getTime() - CALL_RING_TIMEOUT_MS);
  });

  test('no VideoCallInvite table counts 0 call invites; other errors still throw', async (t) => {
    const missing = Object.assign(new Error("Table 'x.VideoCallInvite' doesn't exist"), { original: { code: 'ER_NO_SUCH_TABLE' } });
    const friendRequests = { count: 2, rows: [] };
    stub(t, { callInvites: missing, friendRequests });
    const { pending } = await getUpcoming(ME, { at });
    assert.equal(pending.callInvites, 0);
    assert.equal(pending.friendRequests, 2);

    t.mock.restoreAll();
    stub(t, { callInvites: new Error('Connection lost') });
    await assert.rejects(getUpcoming(ME, { at }), /Connection lost/);
  });

  test('meetings are looked up by the given user id on both participant columns', async (t) => {
    const calls = stub(t);
    await getUpcoming(42, { at });
    const where = calls.find((c) => c.name === 'Meeting.findAll').args[0].where;
    assert.deepEqual(where[db.Sequelize.Op.or], [{ user1_id: 42 }, { user2_id: 42 }]);
  });
});
