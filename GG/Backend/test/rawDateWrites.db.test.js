// DB tests for raw queries that write a Date (D6KELE-78). Sequelize formats Date *replacements* in
// the Node process's local zone but bind values (and model writes) in UTC, so on production's EST
// Node a replacement wrote TutorVocabulary.lastSeenAt 5 h early and /end's recap lost every word.
// Each write here must store the UTC wall clock whatever the process zone. Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// A non-UTC process zone, as on the Plesk host, so these fail on the old code whatever zone the
// machine running the tests is in (CI runs on UTC). Set before anything is imported.
process.env.TZ = 'America/New_York';

const hasDb = Boolean(process.env.DB_HOST);

/** A DATETIME column as MySQL stores it, read without any driver conversion. */
const storedText = async (db, sql, bind) => {
  const [row] = await db.sequelize.query(sql, { bind, type: db.Sequelize.QueryTypes.SELECT });
  return row?.value ?? null;
};

/** 'YYYY-MM-DD HH:MM:SS' read as UTC, in ms. */
const utcMs = (text) => Date.parse(`${text.replace(' ', 'T')}Z`);

/** The stored text is the UTC wall clock of a moment between `from` and `to` (1 s slack for DATETIME rounding). */
const assertUtcBetween = (text, from, to, label) => {
  const ms = utcMs(text);
  assert.ok(ms >= from - 1000 && ms <= to + 1000, `${label} stored as ${text}, expected UTC between ${new Date(from).toISOString()} and ${new Date(to).toISOString()}`);
};

describe('raw Date writes are UTC on a non-UTC server (D6KELE-78)', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let buildVocabularyUpsert;
  let recordActivity;
  let recordMeetingConnected;
  const users = [];
  const meetings = [];

  const profiles = [];

  const createUser = async ({ withProfile = false } = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Test',
      lastName: 'RawDates',
    });
    users.push(user.id);
    if (withProfile) {
      // MeetingModel's user ids reference UserProfile.
      await db.sequelize.query(
        'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
        { replacements: [user.id, 'Student', 'UTC'] }
      );
      profiles.push(user.id);
    }
    return user;
  };

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ buildVocabularyUpsert } = await import('../src/Service/tutorService.js'));
    ({ recordActivity } = await import('../src/Service/dailyActivityService.js'));
    ({ recordMeetingConnected } = await import('../src/Service/meetingCallService.js'));
  });

  after(async () => {
    if (!db) return;
    if (meetings.length) await db.Meeting.destroy({ where: { id: meetings } });
    // The live UserProfile FK has no ON DELETE CASCADE (see APIController.deleteUser), so delete it first.
    if (profiles.length) await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [profiles] });
    if (users.length) {
      // Cascades to TutorSession, TutorVocabulary, UserDailyActivity and MeetingCallActivity.
      await db.UserAccount.destroy({ where: { id: users } });
    }
    await db.sequelize.close().catch(() => {});
  });

  test('the process zone really is New York (guards the test itself)', () => {
    assert.equal(new Date('2026-11-13T12:00:00Z').getHours(), 7);
  });

  test('vocabulary upsert stores lastSeenAt in UTC on insert and on repeat, and it round-trips', async () => {
    const user = await createUser();
    const session = await db.TutorSession.create({ userId: user.id, targetLanguage: 'Korean', proficiencyLevel: 'Beginner' });
    const write = async (at) => {
      const { sql, bind } = buildVocabularyUpsert({ userId: user.id, sessionId: session.id, language: 'Korean', term: '잔', translation: 'cup', at });
      await db.sequelize.query(sql, { bind });
    };
    const read = (column) =>
      storedText(db, `SELECT CAST(${column} AS CHAR) AS value FROM TutorVocabulary WHERE userId = $userId`, { userId: user.id });

    const first = new Date('2026-11-13T12:00:00Z');
    await write(first);
    assert.equal(await read('lastSeenAt'), '2026-11-13 12:00:00');
    assert.equal(await read('createdAt'), '2026-11-13 12:00:00');

    const again = new Date('2026-11-13T12:30:00Z');
    await write(again);
    assert.equal(await read('lastSeenAt'), '2026-11-13 12:30:00');
    assert.equal(await read('updatedAt'), '2026-11-13 12:30:00');
    assert.equal(await read('createdAt'), '2026-11-13 12:00:00', 'a repeat keeps createdAt');

    const row = await db.TutorVocabulary.findOne({ where: { userId: user.id } });
    assert.equal(row.lastSeenAt.toISOString(), again.toISOString(), 'the model reads back the same instant');
    assert.equal(row.timesSeen, 2);
  });

  test('a word upserted after the session started is not older than the session (the /end recap rule)', async () => {
    const user = await createUser();
    const session = await db.TutorSession.create({ userId: user.id, targetLanguage: 'Korean', proficiencyLevel: 'Beginner' });
    const { sql, bind } = buildVocabularyUpsert({ userId: user.id, sessionId: session.id, language: 'Korean', term: '포장', translation: 'takeout', at: new Date() });
    await db.sequelize.query(sql, { bind });
    const inSession = await db.TutorVocabulary.count({
      where: { userId: user.id, lastSeenAt: { [db.Sequelize.Op.gte]: session.startedAt } },
    });
    assert.equal(inSession, 1);
  });

  test('recordActivity stores createdAt and updatedAt in UTC', async () => {
    const user = await createUser();
    const from = Date.now();
    assert.equal(await recordActivity(user.id, { gamesCompleted: 1 }), true);
    assert.equal(await recordActivity(user.id, { gamesCompleted: 1 }), true);
    const to = Date.now();
    for (const column of ['createdAt', 'updatedAt']) {
      const text = await storedText(db, `SELECT CAST(${column} AS CHAR) AS value FROM UserDailyActivity WHERE userId = $userId`, { userId: user.id });
      assertUtcBetween(text, from, to, `UserDailyActivity.${column}`);
    }
  });

  test('recordMeetingConnected stores createdAt in UTC', async () => {
    const a = await createUser({ withProfile: true });
    const b = await createUser({ withProfile: true });
    const meeting = await db.Meeting.create({
      user1_id: a.id, user2_id: b.id, day_of_week: 'Monday', start_time: '10:00:00', end_time: '11:00:00',
    });
    meetings.push(meeting.id);
    const from = Date.now();
    assert.deepEqual(await recordMeetingConnected(a.id, meeting.id), { status: 'recorded' });
    const to = Date.now();
    const text = await storedText(db, 'SELECT CAST(createdAt AS CHAR) AS value FROM MeetingCallActivity WHERE userId = $userId', { userId: a.id });
    assertUtcBetween(text, from, to, 'MeetingCallActivity.createdAt');
    assert.deepEqual(await recordMeetingConnected(a.id, meeting.id), { status: 'duplicate' }, 'INSERT IGNORE still dedupes with bind');
  });
});
