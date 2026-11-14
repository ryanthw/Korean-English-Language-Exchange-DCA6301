// DB test for migration 34backfill-FriendRequest-from-FriendsModel (task 037 review, D6KELE-55).
// The fixtures, `up` and `down` all run in one transaction that is rolled back at the end, so
// the migration's table-wide statements never change the shared dev/CI data.
// Runs only when DB_HOST is set (docs/development.md → Writing tests).
import { describe, test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import migration from '../src/migrations/34backfill-FriendRequest-from-FriendsModel.cjs';

const hasDb = Boolean(process.env.DB_HOST);

describe('migration 34: backfill FriendRequest from FriendsModel', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let transaction;
  let queryInterface;
  const u = [];
  const pairOf = (x, y) => [Math.min(x.id, y.id), Math.max(x.id, y.id)];

  const sql = (text, replacements = []) => db.sequelize.query(text, { replacements, transaction });

  const requestsFor = async (x, y) => {
    const [a, b] = pairOf(x, y);
    const [rows] = await sql('SELECT * FROM FriendRequest WHERE pairUser1Id = ? AND pairUser2Id = ?', [a, b]);
    return rows;
  };

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    transaction = await db.sequelize.transaction();
    // The migration's own queries join the test transaction, so they see the fixtures and are
    // rolled back with them.
    queryInterface = { sequelize: { query: (text, opts = {}) => db.sequelize.query(text, { ...opts, transaction }) } };

    for (let i = 0; i < 10; i += 1) {
      const user = await db.UserAccount.create(
        { email: `test+backfill-${crypto.randomUUID()}@example.com`, firstName: `Bf${i}`, lastName: 'Backfill' },
        { transaction }
      );
      // FriendsModel's FKs point at UserProfile.
      await sql(
        'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
        [user.id, 'Student', 'America/New_York']
      );
      u.push(user);
    }
    const legacy = (user1, user2, status, requester = null) =>
      sql('INSERT INTO FriendsModel (user1_ID, user2_ID, status, requester_id) VALUES (?, ?, ?, ?)', [
        user1.id, user2.id, status, requester?.id ?? null,
      ]);
    const request = (from, to, status, responded) => {
      const [a, b] = pairOf(from, to);
      return db.FriendRequest.create(
        {
          requesterId: from.id, recipientId: to.id, pairUser1Id: a, pairUser2Id: b, status,
          respondedAt: responded ? new Date() : null, lastActionBy: responded ? to.id : null,
        },
        { transaction }
      );
    };

    // u0–u1: legacy only, sorted, requester recorded as the higher id.
    await legacy(u[0], u[1], 'accepted', u[1]);
    // u3–u2: legacy only, stored higher id first, no requester recorded.
    await legacy(u[3], u[2], 'accepted');
    // u4–u5: legacy friendship whose FriendRequest was later removed: left alone.
    await legacy(u[4], u[5], 'accepted');
    await request(u[4], u[5], 'removed', true);
    // u6–u7: accepted in both tables through the app: untouched by up and down.
    await legacy(u[6], u[7], 'accepted', u[6]);
    await request(u[6], u[7], 'accepted', true);
    // u8–u9: a pending legacy row is not a friendship.
    await legacy(u[8], u[9], 'pending', u[8]);

    const log = mock.method(console, 'log', () => {});
    try {
      await migration.up(queryInterface);
    } finally {
      log.mock.restore();
    }
  });

  after(async () => {
    await transaction?.rollback().catch(() => {});
    await db?.sequelize.close().catch(() => {});
  });

  test('adds an accepted FriendRequest for a legacy-only pair, with the recorded requester', async () => {
    const [row, ...extra] = await requestsFor(u[0], u[1]);
    assert.equal(extra.length, 0);
    assert.equal(row.status, 'accepted');
    assert.equal(row.requesterId, u[1].id);
    assert.equal(row.recipientId, u[0].id);
    assert.equal(row.respondedAt, null);
    assert.equal(row.lastActionBy, null);
  });

  test('sorts a pair stored higher id first; without a recorded requester, the lower id asked', async () => {
    const [low, high] = [u[2], u[3]];
    const [row, ...extra] = await requestsFor(low, high);
    assert.equal(extra.length, 0);
    assert.deepEqual([row.pairUser1Id, row.pairUser2Id], [low.id, high.id]);
    assert.equal(row.requesterId, low.id);
    assert.equal(row.recipientId, high.id);
  });

  test('leaves a pair that already has a FriendRequest in another status or accepted', async () => {
    assert.deepEqual((await requestsFor(u[4], u[5])).map((r) => r.status), ['removed']);
    const accepted = await requestsFor(u[6], u[7]);
    assert.equal(accepted.length, 1);
    assert.notEqual(accepted[0].respondedAt, null);
  });

  test('ignores pending legacy rows', async () => {
    assert.deepEqual(await requestsFor(u[8], u[9]), []);
  });

  test('down removes only the backfilled rows', async () => {
    await migration.down(queryInterface);
    assert.deepEqual(await requestsFor(u[0], u[1]), []);
    assert.deepEqual(await requestsFor(u[2], u[3]), []);
    assert.deepEqual((await requestsFor(u[4], u[5])).map((r) => r.status), ['removed']);
    assert.deepEqual((await requestsFor(u[6], u[7])).map((r) => r.status), ['accepted']);
  });
});
