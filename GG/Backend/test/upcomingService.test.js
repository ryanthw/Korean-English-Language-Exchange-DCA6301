import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import {
  MEETING_LIMIT,
  emptyUpcoming,
  toPublicUser,
  shapeMeetings,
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

  test(`soonest first, at most ${MEETING_LIMIT}`, () => {
    const days = ['Tuesday', 'Monday', 'Sunday', 'Saturday', 'Friday', 'Thursday', 'Wednesday'];
    const meetings = days.map((day, i) => meeting(20 + i, ME, 31, day, '18:00', '19:00'));
    const result = shapeMeetings({ viewerId: ME, timeZone: NY, meetings, usersById: users(minji) }, at);
    assert.equal(result.length, MEETING_LIMIT);
    assert.deepEqual(result.map((m) => m.startsAt.slice(0, 10)), [
      '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25',
    ]);
  });

  test('a meeting that has started shows its next occurrence', () => {
    const [result] = shapeMeetings({
      viewerId: ME, timeZone: NY, meetings: [meeting(1, ME, 31, 'Wednesday', '11:30', '12:30')], usersById: users(minji),
    }, at);
    assert.equal(result.startsAt, '2026-10-28T11:30:00-04:00');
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

describe('getUpcoming (models stubbed)', () => {
  const stub = (t, { profile = { default_time_zone: NY }, meetings = [], accounts = [] } = {}) => {
    const calls = [];
    const track = (name, value) => async (...args) => {
      calls.push({ name, args });
      return value;
    };
    t.mock.method(db.UserProfile, 'findByPk', track('UserProfile.findByPk', profile));
    t.mock.method(db.Meeting, 'findAll', track('Meeting.findAll', meetings));
    t.mock.method(db.UserAccount, 'findAll', track('UserAccount.findAll', accounts));
    return calls;
  };

  test('a user with no meetings or profile gets the empty shape', async (t) => {
    const calls = stub(t, { profile: null });
    assert.deepEqual(await getUpcoming(ME, { at }), emptyUpcoming());
    assert.deepEqual(calls.map((c) => c.name).sort(), ['Meeting.findAll', 'UserProfile.findByPk']);
  });

  test('one user query for all partners, reading only PublicUser columns', async (t) => {
    const meetings = Array.from({ length: 10 }, (_, i) => meeting(i + 1, ME, 31 + (i % 2), 'Friday', `1${i}:00`, `1${i}:30`));
    const calls = stub(t, { meetings, accounts: [minji, jisoo] });
    const result = await getUpcoming(ME, { at });
    assert.equal(result.meetings.length, MEETING_LIMIT);
    assert.equal(calls.length, 3);
    const userQuery = calls.find((c) => c.name === 'UserAccount.findAll').args[0];
    assert.deepEqual(userQuery.attributes, ['id', 'firstName', 'profileImage']);
    assert.deepEqual(userQuery.where.id.sort(), [31, 32]);
    assert.ok(!JSON.stringify(result).includes('email'));
  });

  test('meetings are looked up by the given user id on both participant columns', async (t) => {
    const calls = stub(t);
    await getUpcoming(42, { at });
    const where = calls.find((c) => c.name === 'Meeting.findAll').args[0].where;
    assert.deepEqual(where[db.Sequelize.Op.or], [{ user1_id: 42 }, { user2_id: 42 }]);
  });
});
