// DB tests for activityFeedService (task 022). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('activityFeedService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let svc;
  const created = [];
  let alice;
  let bob;

  const createUser = async (firstName, fields = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName,
      lastName: 'Activity',
      ...fields,
    });
    created.push(user.id);
    return user;
  };

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    svc = await import('../src/Service/activityFeedService.js');
    alice = await createUser('Alice');
    bob = await createUser('Bob', { profileImage: '/uploads/bob.png' });
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [alice.id, 'Student', 'Asia/Seoul'] }
    );
  });

  after(async () => {
    if (!db) return;
    if (created.length) {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } }); // cascades to ActivityEvent
    }
    await db.sequelize.close();
  });

  test('recordEvent saves one row with the preview truncated to 120', async () => {
    const ok = await svc.recordEvent({
      recipientId: alice.id, actorId: bob.id, eventType: 'message', entityType: 'message', entityId: 1,
      previewText: '안'.repeat(200),
    });
    assert.equal(ok, true);
    const rows = await db.ActivityEvent.findAll({ where: { recipientId: alice.id }, raw: true });
    assert.equal(rows.length, 1);
    assert.equal(Array.from(rows[0].previewText).length, 120);
    assert.equal(rows[0].actorId, bob.id);
    await db.ActivityEvent.destroy({ where: { recipientId: alice.id } });
  });

  test('a row the DB rejects (unknown recipient) returns false without throwing', async (t) => {
    t.mock.method(console, 'error', () => {});
    const ok = await svc.recordEvent({ recipientId: 2147483000, actorId: null, eventType: 'badge_earned', entityType: 'badge' });
    assert.equal(ok, false);
  });

  test("the feed: 20 newest of 25, only the caller's, actors as PublicUser", async () => {
    const base = Date.parse('2026-10-20T00:00:00Z');
    const rows = Array.from({ length: 25 }, (_, i) => ({
      recipientId: alice.id,
      actorId: i % 5 === 0 ? null : bob.id,
      eventType: i % 5 === 0 ? 'badge_earned' : 'message',
      entityType: i % 5 === 0 ? 'badge' : 'message',
      entityId: i + 1,
      previewText: `event ${i}`,
      createdAt: new Date(base + i * 60000),
      updatedAt: new Date(base + i * 60000),
    }));
    rows.push({ recipientId: bob.id, actorId: alice.id, eventType: 'message', entityType: 'message', entityId: 99, previewText: 'for Bob' });
    await db.ActivityEvent.bulkCreate(rows);

    const feed = await svc.getActivityFeed(alice.id);
    assert.equal(feed.length, 20);
    assert.deepEqual(feed.map((i) => i.preview), Array.from({ length: 20 }, (_, i) => `event ${24 - i}`));
    assert.ok(feed.every((i) => i.preview !== 'for Bob'));
    const fromBob = feed.find((i) => i.actor);
    assert.deepEqual(fromBob.actor, { id: bob.id, firstName: 'Bob', photo: '/uploads/bob.png' });
    assert.equal(feed.find((i) => i.type === 'badge_earned').actor, null);
    assert.equal(feed[0].createdAt, '2026-10-20T09:24:00+09:00'); // Alice's zone
    assert.equal(feed[0].isRead, false);
  });

  test("markRead changes only the caller's rows", async () => {
    const mine = await db.ActivityEvent.findOne({ where: { recipientId: alice.id }, order: [['id', 'DESC']], raw: true });
    const bobs = await db.ActivityEvent.findOne({ where: { recipientId: bob.id }, raw: true });
    const changed = await svc.markRead(alice.id, [mine.id, bobs.id]);
    assert.equal(changed, 1);
    assert.equal((await db.ActivityEvent.findByPk(mine.id)).isRead, true);
    assert.equal((await db.ActivityEvent.findByPk(bobs.id)).isRead, false);
  });

  test('deleting the actor keeps the event with actor null (SET NULL)', async () => {
    const carol = await db.UserAccount.create({ email: `test+${crypto.randomUUID()}@example.com`, firstName: 'Carol', lastName: 'Activity' });
    await svc.recordEvent({ recipientId: bob.id, actorId: carol.id, eventType: 'postcard', entityType: 'postcard', entityId: 5 });
    await carol.destroy();
    const feed = await svc.getActivityFeed(bob.id);
    const postcard = feed.find((i) => i.type === 'postcard');
    assert.ok(postcard);
    assert.equal(postcard.actor, null);
  });
});
