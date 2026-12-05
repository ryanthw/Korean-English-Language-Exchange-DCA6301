// DB tests for the Writing Journal schema (task 060, D6KELE-99; migrations 35create-JournalEntry and
// 36add-journal-counters-to-UserDailyActivity). Runs only when DB_HOST is set.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('JournalEntry table and journal counters', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let recordActivity;
  const users = [];

  const createUser = async () => {
    const user = await db.UserAccount.create({
      email: `test+journal-${crypto.randomUUID()}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Journal',
    });
    users.push(user.id);
    return user;
  };

  const entry = (userId, entryDate, extra = {}) => ({
    userId,
    entryDate,
    targetLanguage: 'Korean',
    content: '오늘은 날씨가 좋았어요.',
    ...extra,
  });

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ recordActivity } = await import('../src/Service/dailyActivityService.js'));
  });

  after(async () => {
    if (users.length) {
      await db.UserDailyActivity.destroy({ where: { userId: users } });
      await db.UserAccount.destroy({ where: { id: users } });
    }
    await db.sequelize.close().catch(() => {});
  });

  it('stores an entry with Korean text, JSON feedback and the defaults', async () => {
    const user = await createUser();
    const feedback = [{ type: 'grammar', original: '좋았어요', suggestion: '좋았습니다', note: 'More formal.' }];
    const created = await db.JournalEntry.create(entry(user.id, '2026-12-01', { feedback }));

    const row = await db.JournalEntry.findByPk(created.id);
    assert.equal(row.content, '오늘은 날씨가 좋았어요.');
    assert.equal(row.entryDate, '2026-12-01');
    assert.deepEqual(row.feedback, feedback);
    assert.equal(row.checkCount, 0);
    assert.equal(row.xpAwarded, false);
    assert.equal(row.checkedContent, null);
    assert.equal(row.correctedText, null);
  });

  it('allows one entry per user per day (AC2)', async () => {
    const user = await createUser();
    const other = await createUser();
    await db.JournalEntry.create(entry(user.id, '2026-12-02'));

    await assert.rejects(
      db.JournalEntry.create(entry(user.id, '2026-12-02')),
      (err) => err.name === 'SequelizeUniqueConstraintError',
    );
    // Another day, or another user on the same day, is fine.
    await db.JournalEntry.create(entry(user.id, '2026-12-03'));
    await db.JournalEntry.create(entry(other.id, '2026-12-02'));
    assert.equal(await db.JournalEntry.count({ where: { userId: user.id } }), 2);
  });

  it("deleting the user deletes their entries (AC2)", async () => {
    const user = await createUser();
    await db.JournalEntry.create(entry(user.id, '2026-12-04'));
    await db.UserAccount.destroy({ where: { id: user.id } });
    assert.equal(await db.JournalEntry.count({ where: { userId: user.id } }), 0);
  });

  it('the history query uses the unique index (D1)', async () => {
    const [plan] = await db.sequelize.query(
      'EXPLAIN SELECT id, entryDate FROM JournalEntry WHERE userId = $userId ORDER BY entryDate DESC LIMIT 20',
      { bind: { userId: users[0] }, type: db.sequelize.QueryTypes.SELECT },
    );
    assert.equal(plan.key, 'JournalEntry_userId_entryDate');
    assert.ok(!String(plan.Extra || '').includes('filesort'), `no filesort: ${plan.Extra}`);
  });

  it('recordActivity increments the journal counters (AC3)', async () => {
    const user = await createUser();
    const at = new Date('2026-12-02T15:00:00Z');
    await recordActivity(user.id, { journalChecks: 1, journalEntries: 1 }, { at });
    await recordActivity(user.id, { journalChecks: 1 }, { at });

    const row = await db.UserDailyActivity.findOne({ where: { userId: user.id, activityDate: '2026-12-02' } });
    assert.equal(row.journalChecks, 2);
    assert.equal(row.journalEntries, 1);
  });
});
