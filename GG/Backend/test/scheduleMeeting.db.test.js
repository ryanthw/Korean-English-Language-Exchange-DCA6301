// DB test for the AI Assistant's scheduleMeeting tool (task 046, D6KELE-61). Runs only when
// DB_HOST is set. CI's Linux MySQL has case-sensitive table names, which is where the tool's
// lowercase `meetingmodel` failed. Calls the tool directly: no Gemini.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('scheduleMeeting tool (DB)', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let pool;
  let scheduleMeeting;
  const created = [];
  // A unique last name: the tool finds the other user with LIKE '%name%' across all users.
  const lastName = `Sched${crypto.randomUUID().slice(0, 8)}`;
  let ana;
  let ben;

  const createUser = async (firstName) => {
    const user = await db.UserAccount.create({ email: `test+${crypto.randomUUID()}@example.com`, firstName, lastName });
    created.push(user.id);
    // MeetingModel's and UserAvailability's FKs point at UserProfile.
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', 'UTC'] },
    );
    return user;
  };

  const meetingsOfPair = () =>
    db.Meeting.findAll({ where: { user1_id: ana.id, user2_id: ben.id }, raw: true });

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ pool } = await import('../src/config/connectDB.js'));
    ({ scheduleMeeting } = await import('../src/mcp/tools/scheduleMeeting.js'));

    ana = await createUser('Ana');
    ben = await createUser('Ben');
    // Raw: FriendsModel's PK is (user1_ID, user2_ID) and the model would add an `id` column.
    await db.sequelize.query(
      "INSERT INTO FriendsModel (user1_ID, user2_ID, status, requester_id) VALUES (?, ?, 'accepted', ?)",
      { replacements: [ana.id, ben.id, ana.id] },
    );
    // Overlap: Monday 10:30–11:00 UTC.
    await db.UserAvailability.create({ user_id: ana.id, day_of_week: 'Monday', start_time: '10:00:00', end_time: '11:00:00' });
    await db.UserAvailability.create({ user_id: ben.id, day_of_week: 'Monday', start_time: '10:30:00', end_time: '12:00:00' });
  });

  after(async () => {
    if (!db) return;
    if (created.length) {
      const { Op } = db.Sequelize;
      await db.ActivityEvent.destroy({ where: { [Op.or]: [{ recipientId: created }, { actorId: created }] } });
      await db.Meeting.destroy({ where: { [Op.or]: [{ user1_id: created }, { user2_id: created }] } });
      await db.UserAvailability.destroy({ where: { user_id: created } });
      await db.sequelize.query('DELETE FROM FriendsModel WHERE user1_ID IN (?) OR user2_ID IN (?)', {
        replacements: [created, created],
      });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } });
    }
    await Promise.resolve(pool?.end?.()).catch(() => {});
    await db.sequelize.close().catch(() => {});
  });

  test('schedules one meeting in the overlap and tells the other user', async (t) => {
    t.mock.method(console, 'log', () => {});
    const result = await scheduleMeeting({ userId: ana.id, targetUserName: `Ben ${lastName}` });
    assert.equal(result.success, true, JSON.stringify(result));

    const meetings = await meetingsOfPair();
    assert.equal(meetings.length, 1);
    assert.equal(meetings[0].day_of_week, 'Monday');

    const events = await db.ActivityEvent.findAll({ where: { actorId: ana.id }, raw: true });
    assert.equal(events.length, 1);
    assert.equal(events[0].recipientId, ben.id);
    assert.equal(events[0].eventType, 'meeting');
    assert.equal(Number(events[0].entityId), meetings[0].id);
  });

  test('a second request for the same slot is a conflict, not a second meeting', async (t) => {
    t.mock.method(console, 'log', () => {});
    const result = await scheduleMeeting({ userId: ana.id, targetUserName: `Ben ${lastName}` });
    assert.equal(result.error, 'Time slot conflict', JSON.stringify(result));
    assert.equal((await meetingsOfPair()).length, 1);
  });
});
