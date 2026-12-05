import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import {
  DAILY_ACTIVITY_COUNTERS,
  cleanDeltas,
  buildUpsert,
  recordActivity,
} from '../src/Service/dailyActivityService.js';

describe('cleanDeltas', () => {
  test('keeps known counters with positive amounts', () => {
    assert.deepEqual(cleanDeltas({ xpEarned: 40, gamesCompleted: 1 }), { xpEarned: 40, gamesCompleted: 1 });
  });

  test('drops unknown, zero, negative and non-numeric amounts', () => {
    assert.deepEqual(
      cleanDeltas({ xp: 10, level: 2, gamesCompleted: 0, xpEarned: -5, chatMessages: 'lots', callMinutes: NaN }),
      {}
    );
  });

  test('rounds fractional amounts and accepts numeric strings', () => {
    assert.deepEqual(cleanDeltas({ speakingSeconds: 12.6, callMinutes: '3' }), { speakingSeconds: 13, callMinutes: 3 });
    assert.deepEqual(cleanDeltas({ xpEarned: 0.4 }), {});
  });

  test('accepts the Writing Journal counters (task 060)', () => {
    assert.deepEqual(cleanDeltas({ journalChecks: 1, journalEntries: 1 }), { journalChecks: 1, journalEntries: 1 });
    assert.deepEqual(cleanDeltas({ journalChecks: 0, journalEntries: -1 }), {});
  });

  test('handles missing input', () => {
    assert.deepEqual(cleanDeltas(undefined), {});
    assert.deepEqual(cleanDeltas(null), {});
    assert.deepEqual(cleanDeltas(5), {});
  });

  test('every counter is accepted', () => {
    const all = Object.fromEntries(DAILY_ACTIVITY_COUNTERS.map((name) => [name, 1]));
    assert.deepEqual(cleanDeltas(all), all);
  });

  test('keeps the AI Tutor counters (task 026, migration 29)', () => {
    assert.deepEqual(cleanDeltas({ aiOtherCalls: 1, tutorXpEarned: 2 }), { aiOtherCalls: 1, tutorXpEarned: 2 });
  });
});

describe('buildUpsert', () => {
  test('inserts and increments only the given columns, with values as bind parameters', () => {
    const now = new Date('2026-10-22T14:00:00Z');
    const { sql, bind, replacements } = buildUpsert(7, '2026-10-22', { xpEarned: 40, gamesCompleted: 1 }, now);
    assert.match(sql, /^INSERT INTO UserDailyActivity \(userId, activityDate, xpEarned, gamesCompleted, createdAt, updatedAt\)/);
    assert.match(sql, /VALUES \(\$userId, \$activityDate, \$xpEarned, \$gamesCompleted, \$now, \$now\)/);
    assert.match(sql, /ON DUPLICATE KEY UPDATE xpEarned = xpEarned \+ \$xpEarned, gamesCompleted = gamesCompleted \+ \$gamesCompleted, updatedAt = \$now$/);
    assert.doesNotMatch(sql, /chatMessages|VALUES\(|\?/);
    assert.deepEqual(bind, { userId: 7, activityDate: '2026-10-22', now, xpEarned: 40, gamesCompleted: 1 });
    // Bind, not replacements: Date replacements are written in the server's local zone (D6KELE-78).
    assert.equal(replacements, undefined);
    for (const name of sql.match(/\$\w+/g)) assert.ok(name.slice(1) in bind, `${name} has a bind value`);
  });
});

describe('recordActivity without a database', () => {
  test('skips the DB entirely when there is nothing to record', async (t) => {
    const query = t.mock.method(db.sequelize, 'query', async () => {
      throw new Error('should not be called');
    });
    const findByPk = t.mock.method(db.UserProfile, 'findByPk', async () => null);
    assert.equal(await recordActivity(7, { xp: 10 }), false);
    assert.equal(await recordActivity(null, { xpEarned: 10 }), false);
    assert.equal(query.mock.callCount(), 0);
    assert.equal(findByPk.mock.callCount(), 0);
  });

  test('uses the profile time zone for the date and never throws', async (t) => {
    t.mock.method(db.UserProfile, 'findByPk', async () => ({ default_time_zone: 'Asia/Seoul' }));
    const query = t.mock.method(db.sequelize, 'query', async () => [[], 1]);
    // 15:30 UTC on Oct 21 is 00:30 on Oct 22 in Seoul.
    assert.equal(await recordActivity(7, { gamesCompleted: 1 }, { at: new Date('2026-10-21T15:30:00Z') }), true);
    assert.equal(query.mock.calls[0].arguments[1].bind.activityDate, '2026-10-22');

    query.mock.mockImplementation(async () => {
      throw new Error('connection lost');
    });
    assert.equal(await recordActivity(7, { gamesCompleted: 1 }), false);
  });

  test('rethrows when the caller passed a transaction', async (t) => {
    t.mock.method(db.UserProfile, 'findByPk', async () => null);
    t.mock.method(db.sequelize, 'query', async () => {
      throw new Error('Deadlock found');
    });
    const transaction = {};
    await assert.rejects(recordActivity(7, { gamesCompleted: 1 }, { transaction }), /Deadlock found/);
  });
});
