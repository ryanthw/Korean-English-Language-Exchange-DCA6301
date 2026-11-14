// Unit test (task 022): the AI Assistant's scheduleMeeting tool records a 'meeting' feed event
// for the other user. No database and no Gemini: the pool, models and availability are mocked.
// The real-DB path is scheduleMeeting.db.test.js (task 046); this file covers the failure cases.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import { pool } from '../src/config/connectDB.js';
import availabilityService from '../src/Service/availabilityService.js';
import { scheduleMeeting } from '../src/mcp/tools/scheduleMeeting.js';

const ME = 11;
const BOB = { id: 22, firstName: 'Bob', lastName: 'Builder' };
const SLOT = { day_of_week: 'Monday', start_time: '10:00:00', end_time: '11:00:00' };

function stub(t, { createMeeting = async () => ({ id: 77 }), createEvent = async () => ({}) } = {}) {
  t.mock.method(console, 'log', () => {});
  const execute = t.mock.method(pool, 'execute', async (sql) => {
    if (/FROM useraccount/i.test(sql)) return [[BOB]];
    if (/FROM FriendsModel/i.test(sql)) return [[{ user1_ID: ME, user2_ID: BOB.id }]];
    return [[]]; // no conflicting meetings
  });
  t.mock.method(db.UserProfile, 'findByPk', async () => ({ default_time_zone: 'UTC' }));
  t.mock.method(availabilityService, 'getAvailability', async () => [SLOT]);
  const insert = t.mock.method(db.Meeting, 'create', createMeeting);
  const create = t.mock.method(db.ActivityEvent, 'create', createEvent);
  return { insert, create, execute };
}

describe('scheduleMeeting tool → activity feed', () => {
  test('one meeting event for the other user, with the new meeting id', async (t) => {
    const { insert, create } = stub(t);
    const result = await scheduleMeeting({ userId: String(ME), targetUserName: 'Bob Builder' });
    assert.equal(result.success, true);
    assert.equal(insert.mock.callCount(), 1);
    assert.equal(create.mock.callCount(), 1);
    assert.deepEqual(create.mock.calls[0].arguments[0], {
      recipientId: BOB.id, actorId: ME, eventType: 'meeting', entityType: 'meeting', entityId: 77, previewText: '',
    });
  });

  test("the conflict check uses the model's table name, not `meetingmodel` (task 046)", async (t) => {
    const { execute } = stub(t);
    await scheduleMeeting({ userId: ME, targetUserName: 'Bob Builder' });
    const conflictSql = execute.mock.calls.map((c) => c.arguments[0]).find((sql) => /day_of_week = \?/.test(sql));
    assert.ok(conflictSql, 'the conflict query ran');
    assert.ok(conflictSql.includes(`\`${db.Meeting.getTableName()}\``), conflictSql);
  });

  test('a failing event insert still schedules the meeting (AC2)', async (t) => {
    t.mock.method(console, 'error', () => {});
    stub(t, { createEvent: async () => { throw new Error('DB down'); } });
    const result = await scheduleMeeting({ userId: ME, targetUserName: 'Bob Builder' });
    assert.equal(result.success, true);
  });

  test('no event when the meeting isn’t created', async (t) => {
    t.mock.method(console, 'error', () => {});
    // What Model.create throws on MySQL's ER_DUP_ENTRY: the message is "Validation error".
    const duplicate = new db.Sequelize.UniqueConstraintError({ message: 'Validation error' });
    const { create } = stub(t, { createMeeting: async () => { throw duplicate; } });
    const result = await scheduleMeeting({ userId: ME, targetUserName: 'Bob Builder' });
    assert.equal(result.error, 'Meeting already exists');
    assert.equal(create.mock.callCount(), 0);
  });
});
