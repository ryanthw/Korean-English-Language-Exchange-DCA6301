// Unit tests for activityFeedService (task 022). No database: the model methods are mocked.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import {
  ACTIVITY_EVENT_TYPES,
  FEED_LIMIT,
  MAX_FEED_LIMIT,
  PREVIEW_MAX_LENGTH,
  READ_IDS_MAX,
  truncatePreview,
  buildEventRow,
  recordEvent,
  recordEvents,
  recordQuestCompleted,
  recordTeamQuestCompleted,
  shapeActivityItem,
  parseReadIds,
  getActivityFeed,
  markRead,
} from '../src/Service/activityFeedService.js';

const ITEM_KEYS = ['id', 'type', 'actor', 'preview', 'entityType', 'entityId', 'isRead', 'createdAt'].sort();

const event = (fields = {}) => ({
  recipientId: 2, actorId: 1, eventType: 'message', entityType: 'message', entityId: 10, previewText: 'Hi!', ...fields,
});

/** Silences the service's error logs for one test. */
const quiet = (t) => t.mock.method(console, 'error', () => {});

describe('truncatePreview', () => {
  test('keeps short text and collapses whitespace', () => {
    assert.equal(truncatePreview('  hello \n\n there  '), 'hello there');
  });

  test('cuts text over 120 characters to 120, ending with …', () => {
    const out = truncatePreview('a'.repeat(200));
    assert.equal(Array.from(out).length, PREVIEW_MAX_LENGTH);
    assert.ok(out.endsWith('…'));
    assert.equal(truncatePreview('b'.repeat(120)), 'b'.repeat(120));
  });

  test('never splits a multi-byte character (emoji, Hangul)', () => {
    const out = truncatePreview('😀'.repeat(130));
    assert.equal(Array.from(out).length, PREVIEW_MAX_LENGTH);
    assert.equal(out, `${'😀'.repeat(119)}…`);
    assert.equal(truncatePreview('안녕하세요'), '안녕하세요');
  });

  test('null, numbers and objects → empty string', () => {
    for (const value of [null, undefined, 42, {}, ['x']]) assert.equal(truncatePreview(value), '');
  });
});

describe('buildEventRow', () => {
  test('a valid event, with numeric strings coerced and the preview truncated', () => {
    const row = buildEventRow(event({ recipientId: '2', actorId: '1', entityId: '10', previewText: 'x'.repeat(150) }));
    assert.deepEqual({ ...row, previewText: row.previewText.length }, {
      recipientId: 2, actorId: 1, eventType: 'message', entityType: 'message', entityId: 10, previewText: 120,
    });
  });

  test('system events have a null actor; a missing entity id is null', () => {
    const row = buildEventRow(event({ actorId: null, entityId: undefined, eventType: 'badge_earned', entityType: 'badge' }));
    assert.equal(row.actorId, null);
    assert.equal(row.entityId, null);
  });

  test('null for an unknown type, a bad recipient or entity type, or a self-event', () => {
    assert.equal(buildEventRow(event({ eventType: 'poke' })), null);
    for (const recipientId of [null, 0, -1, 'abc', 1.5, true]) assert.equal(buildEventRow(event({ recipientId })), null);
    for (const entityType of ['', null, 'x'.repeat(31)]) assert.equal(buildEventRow(event({ entityType })), null);
    assert.equal(buildEventRow(event({ recipientId: 5, actorId: 5 })), null);
    assert.equal(buildEventRow(undefined), null);
  });

  test('every contract type is accepted', () => {
    assert.deepEqual([...ACTIVITY_EVENT_TYPES], [
      'message', 'postcard', 'friend_request', 'challenge', 'team_invite', 'badge_earned', 'meeting', 'quest_completed',
    ]);
    for (const eventType of ACTIVITY_EVENT_TYPES) assert.ok(buildEventRow(event({ eventType })));
  });
});

describe('recordEvent / recordEvents', () => {
  test('saves one row and passes the transaction through', async (t) => {
    const create = t.mock.method(db.ActivityEvent, 'create', async () => ({}));
    const transaction = { id: 'tx' };
    assert.equal(await recordEvent(event(), { transaction }), true);
    assert.equal(create.mock.callCount(), 1);
    assert.equal(create.mock.calls[0].arguments[0].recipientId, 2);
    assert.equal(create.mock.calls[0].arguments[1].transaction, transaction);
  });

  test('an invalid event saves nothing and returns false', async (t) => {
    const create = t.mock.method(db.ActivityEvent, 'create', async () => ({}));
    assert.equal(await recordEvent(event({ actorId: 2 })), false);
    assert.equal(create.mock.callCount(), 0);
  });

  test('never throws when the insert fails, with or without a transaction (plan D4)', async (t) => {
    quiet(t);
    t.mock.method(db.ActivityEvent, 'create', async () => { throw new Error('DB down'); });
    assert.equal(await recordEvent(event()), false);
    assert.equal(await recordEvent(event(), { transaction: {} }), false);
  });

  test('recordEvents bulk-inserts only the valid rows and never throws', async (t) => {
    const bulk = t.mock.method(db.ActivityEvent, 'bulkCreate', async () => []);
    assert.equal(await recordEvents([event(), event({ recipientId: null }), event({ recipientId: 3 })]), 2);
    assert.equal(bulk.mock.calls[0].arguments[0].length, 2);
    assert.equal(await recordEvents([]), 0);
    assert.equal(await recordEvents(null), 0);
    assert.equal(bulk.mock.callCount(), 1);

    quiet(t);
    bulk.mock.mockImplementation(async () => { throw new Error('DB down'); });
    assert.equal(await recordEvents([event()]), 0);
  });

  test('recordQuestCompleted: a system event for the user with the quest title', async (t) => {
    const create = t.mock.method(db.ActivityEvent, 'create', async () => ({}));
    await recordQuestCompleted('7', { id: 3, title: 'Play 3 games' });
    assert.deepEqual(create.mock.calls[0].arguments[0], {
      recipientId: 7, actorId: null, eventType: 'quest_completed', entityType: 'quest', entityId: 3, previewText: 'Play 3 games',
    });
  });

  test('recordTeamQuestCompleted: one event per current member (plan D2), never throws', async (t) => {
    const findAll = t.mock.method(db.TeamMember, 'findAll', async () => [{ userId: 4 }, { userId: 5 }]);
    const bulk = t.mock.method(db.ActivityEvent, 'bulkCreate', async () => []);
    assert.equal(await recordTeamQuestCompleted(9, { id: 3, title: 'Team effort' }), 2);
    assert.deepEqual(findAll.mock.calls[0].arguments[0].where, { teamId: 9 });
    assert.deepEqual(bulk.mock.calls[0].arguments[0].map((r) => [r.recipientId, r.actorId, r.entityId]), [[4, null, 3], [5, null, 3]]);

    quiet(t);
    findAll.mock.mockImplementation(async () => { throw new Error('DB down'); });
    assert.equal(await recordTeamQuestCompleted(9, { id: 3 }), 0);
  });
});

describe('shapeActivityItem', () => {
  const row = {
    id: 5, recipientId: 2, actorId: 1, eventType: 'message', entityType: 'message', entityId: 10,
    previewText: 'Hi!', isRead: 0, createdAt: new Date('2026-10-21T16:00:00Z'),
  };
  const usersById = new Map([[1, { id: 1, firstName: 'Minji', photo: null }]]);

  test('contract keys only, actor as PublicUser, createdAt in the user zone', () => {
    const item = shapeActivityItem(row, usersById, 'America/New_York');
    assert.deepEqual(Object.keys(item).sort(), ITEM_KEYS);
    assert.deepEqual(item, {
      id: 5, type: 'message', actor: { id: 1, firstName: 'Minji', photo: null }, preview: 'Hi!',
      entityType: 'message', entityId: 10, isRead: false, createdAt: '2026-10-21T12:00:00-04:00',
    });
  });

  test('system event or deleted actor → actor null; isRead 1 → true; no zone → UTC', () => {
    assert.equal(shapeActivityItem({ ...row, actorId: null }, usersById).actor, null);
    assert.equal(shapeActivityItem({ ...row, actorId: 99 }, usersById).actor, null);
    const item = shapeActivityItem({ ...row, isRead: 1, entityId: null }, usersById, null);
    assert.equal(item.isRead, true);
    assert.equal(item.entityId, null);
    assert.equal(item.createdAt, '2026-10-21T16:00:00+00:00');
  });
});

describe('parseReadIds', () => {
  test('1–50 positive integers, de-duplicated', () => {
    assert.deepEqual(parseReadIds({ ids: [3, 1, 3] }), [3, 1]);
    assert.equal(parseReadIds({ ids: Array.from({ length: READ_IDS_MAX }, (_, i) => i + 1) }).length, READ_IDS_MAX);
  });

  test('null for anything else', () => {
    const bad = [
      undefined, null, {}, { ids: [] }, { ids: 'x' }, { ids: 5 },
      { ids: Array.from({ length: READ_IDS_MAX + 1 }, (_, i) => i + 1) },
      { ids: [1, '2'] }, { ids: [0] }, { ids: [-1] }, { ids: [1.5] }, { ids: [null] }, { ids: [NaN] },
    ];
    for (const body of bad) assert.equal(parseReadIds(body), null, JSON.stringify(body));
  });
});

describe('getActivityFeed', () => {
  const stub = (t, { rows = [], profile = { default_time_zone: 'Asia/Seoul' }, accounts = [] } = {}) => {
    const findAll = t.mock.method(db.ActivityEvent, 'findAll', async () => rows);
    const profileCall = t.mock.method(db.UserProfile, 'findByPk', async () => profile);
    const users = t.mock.method(db.UserAccount, 'findAll', async () => accounts);
    return { findAll, profileCall, users };
  };

  test("only the caller's rows, newest first, 20 by default", async (t) => {
    const { findAll, users } = stub(t);
    assert.deepEqual(await getActivityFeed(42), []);
    const options = findAll.mock.calls[0].arguments[0];
    assert.deepEqual(options.where, { recipientId: 42 });
    assert.deepEqual(options.order, [['createdAt', 'DESC'], ['id', 'DESC']]);
    assert.equal(options.limit, FEED_LIMIT);
    assert.equal(users.mock.callCount(), 0, 'no user query for an empty feed');
  });

  test('limit is capped, and a bad limit falls back to 20', async (t) => {
    const { findAll } = stub(t);
    await getActivityFeed(1, { limit: 5 });
    await getActivityFeed(1, { limit: 1000 });
    await getActivityFeed(1, { limit: 'x' });
    assert.deepEqual(findAll.mock.calls.map((c) => c.arguments[0].limit), [5, MAX_FEED_LIMIT, FEED_LIMIT]);
  });

  test('one query for all actors, public fields only', async (t) => {
    const at = new Date('2026-10-21T16:00:00Z');
    const rows = [
      { id: 3, actorId: 1, eventType: 'message', entityType: 'message', entityId: 9, previewText: 'a', isRead: 0, createdAt: at },
      { id: 2, actorId: 1, eventType: 'postcard', entityType: 'postcard', entityId: 4, previewText: '', isRead: 1, createdAt: at },
      { id: 1, actorId: null, eventType: 'badge_earned', entityType: 'badge', entityId: 7, previewText: 'First Steps', isRead: 0, createdAt: at },
    ];
    const accounts = [{ id: 1, firstName: 'Minji', profileImage: '/uploads/m.png' }];
    const { users } = stub(t, { rows, accounts });
    const feed = await getActivityFeed(2);

    assert.equal(users.mock.callCount(), 1);
    assert.deepEqual(users.mock.calls[0].arguments[0].where, { id: [1] });
    assert.deepEqual(users.mock.calls[0].arguments[0].attributes, ['id', 'firstName', 'profileImage']);
    assert.deepEqual(feed.map((i) => i.id), [3, 2, 1]);
    assert.deepEqual(feed[0].actor, { id: 1, firstName: 'Minji', photo: '/uploads/m.png' });
    assert.equal(feed[2].actor, null);
    assert.equal(feed[0].createdAt, '2026-10-22T01:00:00+09:00');
  });
});

describe('markRead', () => {
  test("updates only the caller's unread rows with these ids", async (t) => {
    const update = t.mock.method(db.ActivityEvent, 'update', async () => [2]);
    assert.equal(await markRead(42, [1, 2, 3]), 2);
    const [values, options] = update.mock.calls[0].arguments;
    assert.deepEqual(values, { isRead: true });
    assert.deepEqual(options.where, { recipientId: 42, id: [1, 2, 3], isRead: false });
  });

  test('no ids → no query', async (t) => {
    const update = t.mock.method(db.ActivityEvent, 'update', async () => [0]);
    assert.equal(await markRead(42, []), 0);
    assert.equal(update.mock.callCount(), 0);
  });
});
