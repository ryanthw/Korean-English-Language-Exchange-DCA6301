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
  let hasCallTable = false;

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
      const teams = await db.Team.findAll({ where: { ownerID: created }, attributes: ['id'], raw: true });
      await db.TeamInvite.destroy({ where: { [Op.or]: [{ inviteeId: created }, { teamId: teams.map((t) => t.id) }] } });
      await db.Team.destroy({ where: { ownerID: created } });
      await db.Challenge.destroy({ where: { [Op.or]: [{ challengerId: created }, { challengedId: created }] } });
      await db.FriendRequest.destroy({ where: { [Op.or]: [{ requesterId: created }, { recipientId: created }] } });
      if (hasCallTable) {
        await db.VideoCallInvite.destroy({ where: { [Op.or]: [{ callerId: created }, { calleeId: created }] } });
      }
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

  describe('pending', () => {
    let hana;
    let jun;
    let now;
    let expectedItems;

    /** Moves a row's createdAt (bind, not replacements: Sequelize formats Date replacements in local time). */
    const backdate = (table, id, date) =>
      db.sequelize.query(`UPDATE \`${table}\` SET createdAt = $1 WHERE id = $2`, { bind: [date, id] });

    const friendRequest = (from, to, status = 'pending') => db.FriendRequest.create({
      requesterId: from.id, recipientId: to.id, status,
      pairUser1Id: Math.min(from.id, to.id), pairUser2Id: Math.max(from.id, to.id),
    });

    before(async () => {
      hasCallTable = (await db.sequelize.getQueryInterface().showAllTables())
        .some((name) => String(name).toLowerCase() === 'videocallinvite');
      hana = await createUser('Hana', 'Asia/Seoul');
      jun = await createUser('Jun', 'Asia/Seoul');
      now = new Date();

      // Friend requests to Alice: one pending from Bob. Alice's own request to Carol and a rejected one don't count.
      const fromBob = await friendRequest(bob, alice);
      await backdate('FriendRequest', fromBob.id, new Date(now.getTime() - 3 * 60 * 60 * 1000));
      await friendRequest(alice, carol);
      await friendRequest(hana, alice, 'rejected');

      // Challenges to Alice: a fresh one counts; a 25 h-old one is expired in v5; outgoing and accepted don't count.
      const fresh = await db.Challenge.create({ challengerId: carol.id, challengedId: alice.id, gameType: 'term-matching' });
      await backdate('Challenge', fresh.id, new Date(now.getTime() - 60 * 60 * 1000));
      const stale = await db.Challenge.create({ challengerId: hana.id, challengedId: alice.id, gameType: 'grammar-quiz' });
      await backdate('Challenge', stale.id, new Date(now.getTime() - 25 * 60 * 60 * 1000));
      await db.Challenge.create({ challengerId: alice.id, challengedId: bob.id, gameType: 'term-matching' });
      await db.Challenge.create({ challengerId: jun.id, challengedId: alice.id, gameType: 'term-matching', status: 'accepted' });

      // Team invites to Alice: one pending from Hana's team, one declined from Jun's.
      const suffix = crypto.randomUUID().slice(0, 8);
      const hanasTeam = await db.Team.create({ name: `Test Team ${suffix}`, inviteCode: suffix, ownerID: hana.id });
      const junsTeam = await db.Team.create({ name: `Test Team 2 ${suffix}`, inviteCode: suffix.split('').reverse().join(''), ownerID: jun.id });
      const invite = await db.TeamInvite.create({ teamId: hanasTeam.id, inviterId: hana.id, inviteeId: alice.id });
      await backdate('TeamInvite', invite.id, new Date(now.getTime() - 2 * 60 * 60 * 1000));
      await db.TeamInvite.create({ teamId: junsTeam.id, inviterId: jun.id, inviteeId: alice.id, status: 'declined' });

      if (hasCallTable) {
        // Ringing calls to Alice: a fresh one counts; a 60 s-old ring is missed in v5; answered ones don't count.
        await db.VideoCallInvite.create({ callerId: bob.id, calleeId: alice.id, channelId: `test-${suffix}-1` });
        const oldRing = await db.VideoCallInvite.create({ callerId: carol.id, calleeId: alice.id, channelId: `test-${suffix}-2` });
        await backdate('VideoCallInvite', oldRing.id, new Date(now.getTime() - 60 * 1000));
        await db.VideoCallInvite.create({ callerId: hana.id, calleeId: alice.id, channelId: `test-${suffix}-3`, status: 'accepted' });
      }

      // Newest first: challenge (1 h ago), team invite (2 h), friend request (3 h).
      expectedItems = [
        ['challenge', fresh.id, carol.id, 'term-matching'],
        ['teamInvite', invite.id, hana.id, `Test Team ${suffix}`],
        ['friendRequest', fromBob.id, bob.id, null],
      ];
    });

    test('counts and items match the seeded rows: incoming, still pending, not stale', async () => {
      const { pending } = await getUpcoming(alice.id, { at: now });
      assert.equal(pending.friendRequests, 1);
      assert.equal(pending.challenges, 1);
      assert.equal(pending.teamInvites, 1);
      assert.deepEqual(pending.items.map((i) => [i.type, i.id, i.from.id, i.detail]), expectedItems);
      assert.match(pending.items[0].createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-0[45]:00$/); // Alice is in New York
    });

    test('ringing call invites that haven’t timed out', async (t) => {
      if (!hasCallTable) return t.skip('no VideoCallInvite table (created only by sequelize.sync)');
      const { pending } = await getUpcoming(alice.id, { at: now });
      assert.equal(pending.callInvites, 1);
    });

    test('another user’s pending items never appear', async () => {
      const forCarol = await getUpcoming(carol.id, { at: now });
      assert.equal(forCarol.pending.friendRequests, 1); // Alice → Carol
      assert.deepEqual(forCarol.pending.items.map((i) => [i.type, i.from.id]), [['friendRequest', alice.id]]);
      const forBob = await getUpcoming(bob.id, { at: now });
      assert.equal(forBob.pending.challenges, 1); // Alice → Bob
      assert.equal(forBob.pending.friendRequests, 0);
      assert.equal(forBob.pending.teamInvites, 0);
      assert.equal(forBob.pending.callInvites, 0);
    });

    test('no email in the pending items', async () => {
      const json = JSON.stringify(await getUpcoming(alice.id, { at: now }));
      assert.ok(!json.includes('@example.com'));
    });

    test('a fixed number of SQL queries (10 with data, 9 without)', async () => {
      const original = db.sequelize.options.logging;
      let queries = 0;
      db.sequelize.options.logging = () => { queries += 1; };
      try {
        await getUpcoming(alice.id, { at: now });
        const withData = queries;
        queries = 0;
        await getUpcoming(jun.id, { at: now });
        assert.deepEqual([withData, queries], [10, 9]);
      } finally {
        db.sequelize.options.logging = original;
      }
    });
  });
});
