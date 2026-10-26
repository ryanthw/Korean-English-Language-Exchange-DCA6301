// DB tests for getUpcoming (task 007). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('upcomingService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let getUpcoming;
  const created = [];
  // Wednesday 2026-10-21, 12:00 in New York, 01:00 Thursday in Seoul.
  const at = new Date('2026-10-21T16:00:00Z');
  let alice;
  let bob;
  let carol;

  const createUser = async (firstName, timeZone, fields = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName,
      lastName: 'Upcoming',
      ...fields,
    });
    created.push(user.id);
    // MeetingModel's FKs point at UserProfile, so every participant has a profile row.
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', timeZone] }
    );
    return user;
  };

  const createMeeting = (user1, user2, day_of_week, start_time, end_time, topic = null) =>
    db.Meeting.create({ user1_id: user1.id, user2_id: user2.id, day_of_week, start_time, end_time, topic });

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ getUpcoming } = await import('../src/Service/upcomingService.js'));

    alice = await createUser('Alice', 'America/New_York');
    bob = await createUser('Bob', 'Asia/Seoul', { profileImage: '/uploads/bob.png' });
    carol = await createUser('Carol', 'Not/AZone'); // not an IANA zone → UTC

    await createMeeting(alice, bob, 'Friday', '19:00:00', '20:00:00', 'Language exchange'); // Alice created it
    await createMeeting(carol, alice, 'Thursday', '09:00:00', '09:30:00'); // Carol created it
    await createMeeting(alice, bob, 'Wednesday', '08:00:00', '09:00:00'); // earlier today in NY → next week
    await createMeeting(bob, carol, 'Wednesday', '18:00:00', '19:00:00'); // Alice isn't in it
  });

  after(async () => {
    if (!db) return;
    if (created.length) {
      const { Op } = db.Sequelize;
      await db.Meeting.destroy({ where: { [Op.or]: [{ user1_id: created }, { user2_id: created }] } });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } });
    }
    await db.sequelize.close().catch(() => {});
  });

  test('meetings match the seeded rows, in the viewer’s zone, soonest first', async () => {
    const { meetings } = await getUpcoming(alice.id, { at });
    assert.deepEqual(meetings.map(({ id, ...rest }) => rest), [
      { partner: { id: carol.id, firstName: 'Carol', photo: null },
        startsAt: '2026-10-22T09:00:00-04:00', endsAt: '2026-10-22T09:30:00-04:00', topic: null },
      { partner: { id: bob.id, firstName: 'Bob', photo: '/uploads/bob.png' },
        startsAt: '2026-10-23T19:00:00-04:00', endsAt: '2026-10-23T20:00:00-04:00', topic: 'Language exchange' },
      { partner: { id: bob.id, firstName: 'Bob', photo: '/uploads/bob.png' },
        startsAt: '2026-10-28T08:00:00-04:00', endsAt: '2026-10-28T09:00:00-04:00', topic: null },
    ]);
  });

  test('a meeting between two other users is never returned', async () => {
    const forAlice = await getUpcoming(alice.id, { at });
    const partnerIds = forAlice.meetings.map((m) => m.partner.id);
    assert.ok(!partnerIds.includes(alice.id));
    assert.equal(forAlice.meetings.length, 3);

    const forCarol = await getUpcoming(carol.id, { at });
    assert.deepEqual(forCarol.meetings.map((m) => m.partner.id).sort(), [alice.id, bob.id].sort());
  });

  test('the same slot is read in each viewer’s own zone (UTC for an invalid zone)', async () => {
    const forBob = await getUpcoming(bob.id, { at });
    assert.equal(forBob.meetings[0].startsAt, '2026-10-23T19:00:00+09:00'); // Friday 19:00 in Seoul
    const forCarol = await getUpcoming(carol.id, { at });
    assert.equal(forCarol.meetings[0].startsAt, '2026-10-21T18:00:00+00:00'); // Wednesday 18:00 UTC with Bob
  });

  test('no email or other private fields in the response', async () => {
    const json = JSON.stringify(await getUpcoming(alice.id, { at }));
    assert.ok(!json.includes('@example.com'));
    assert.ok(!json.includes('lastName'));
  });

  test('a user with no meetings gets the empty shape', async () => {
    const dave = await createUser('Dave', 'Asia/Seoul');
    assert.deepEqual(await getUpcoming(dave.id, { at }), {
      meetings: [],
      pending: { friendRequests: 0, challenges: 0, teamInvites: 0, callInvites: 0, items: [] },
    });
  });
});
