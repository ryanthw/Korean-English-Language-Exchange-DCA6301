// HTTP test for task 037 (D6KELE-55, D3): accepting a friend request awards met badges
// ("Social Butterfly") to both users, and each user gets a badge_earned activity event. Since task
// 071 (D6KELE-76) the body also lists the accepting user's new badges (`newBadges`), never the
// requester's. Rejecting awards nothing. Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);

describe('accepting a friend request awards badges', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const store = new session.MemoryStore();
  let db;
  let pool;
  let server;
  let baseUrl;
  let cookieName;
  let butterfly;
  const users = {};
  const requests = [];

  const createUser = async (label, attrs = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `Fab${label}`,
      lastName: 'Badges',
      ...attrs,
    });
    // FriendsModel's FKs point at UserProfile, and accept writes a FriendsModel row.
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', 'America/New_York'] }
    );
    users[label] = user;
    return user;
  };

  const pendingRequest = async (from, to) => {
    const r = await db.FriendRequest.create({
      requesterId: from.id, recipientId: to.id,
      pairUser1Id: Math.min(from.id, to.id), pairUser2Id: Math.max(from.id, to.id), status: 'pending',
    });
    requests.push(r);
    return r;
  };

  /** Puts a session for `userId` straight into the store; returns its signed cookie. */
  const seedSession = async (userId) => {
    const sid = crypto.randomUUID();
    const sess = {
      cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: '/' },
      userId,
    };
    await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
    const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
    return `${cookieName}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
  };

  const respond = async (request, action, user) =>
    fetch(`${baseUrl}/api/v1/friendRequests/${request.id}/${action}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: await seedSession(user.id) },
      body: JSON.stringify({ userId: user.id }),
    });

  const badgeNames = async (user) => {
    const rows = await db.UserBadge.findAll({ where: { userId: user.id }, include: [{ model: db.Badge, as: 'badge' }] });
    return rows.map((ub) => ub.badge.name).sort();
  };

  const badgeEvents = (user) =>
    db.ActivityEvent.findAll({ where: { recipientId: user.id, eventType: 'badge_earned' }, raw: true });

  before(async () => {
    // Imported after SESSION_SECRET is set.
    const { createApp } = await import('../src/app.js');
    ({ SESSION_COOKIE_NAME: cookieName } = await import('../src/config/session.js'));
    ({ default: db } = await import('../src/models/index.js'));
    ({ pool } = await import('../src/config/connectDB.js'));
    const { syncBadgeDefinitions } = await import('../src/Service/milestoneService.js');
    await syncBadgeDefinitions();
    butterfly = await db.Badge.findOne({ where: { name: 'Social Butterfly' } });

    for (const label of ['asker', 'accepter', 'hopeful', 'decliner', 'veteran', 'newcomer', 'unlucky', 'unluckier', 'seeker', 'holder']) {
      await createUser(label);
    }
    // Level 5 meets "Level 2" and "Level 5", which accept must not award (review: friends badges only).
    await createUser('leveled', { level: 5 });
    await createUser('plain');

    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server?.close();
    const ids = Object.values(users).map((u) => u.id);
    if (ids.length) {
      await db.ActivityEvent.destroy({ where: { recipientId: ids } });
      await db.UserBadge.destroy({ where: { userId: ids } });
      if (requests.length) await db.FriendRequest.destroy({ where: { id: requests.map((r) => r.id) } });
      await db.sequelize.query('DELETE FROM FriendsModel WHERE user1_ID IN (?) OR user2_ID IN (?)', { replacements: [ids, ids] });
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] });
      await db.UserAccount.destroy({ where: { id: ids } });
    }
    await db?.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  /** The badge as the game endpoints and accept return it (task 071, D1). */
  const shaped = (b) => ({ id: b.id, name: b.name, description: b.description, icon: b.icon, tier: b.tier, category: b.category });

  test("accept: both users get Social Butterfly and a badge_earned event; the body lists only the accepter's", async () => {
    const request = await pendingRequest(users.asker, users.accepter);
    const res = await respond(request, 'accept', users.accepter);
    assert.equal(res.status, 200);
    // The requester earned it too, but only the accepter's badges are in the body (task 071).
    assert.deepEqual(await res.json(), { message: 'Friend request accepted', newBadges: [shaped(butterfly)] });

    for (const user of [users.asker, users.accepter]) {
      assert.deepEqual(await badgeNames(user), ['Social Butterfly'], user.firstName);
      const events = await badgeEvents(user);
      assert.equal(events.length, 1, user.firstName);
      assert.equal(events[0].entityId, butterfly.id);
    }
  });

  test('reject: no badges, no badge events', async () => {
    const request = await pendingRequest(users.hopeful, users.decliner);
    const res = await respond(request, 'reject', users.decliner);
    assert.equal(res.status, 200);
    for (const user of [users.hopeful, users.decliner]) {
      assert.deepEqual(await badgeNames(user), [], user.firstName);
      assert.equal((await badgeEvents(user)).length, 0, user.firstName);
    }
  });

  test('accept awards only friends badges, not other met badges (review)', async () => {
    const request = await pendingRequest(users.leveled, users.plain);
    assert.equal((await respond(request, 'accept', users.plain)).status, 200);
    assert.deepEqual(await badgeNames(users.leveled), ['Social Butterfly']);
    assert.equal((await badgeEvents(users.leveled)).length, 1);
  });

  test('a badge the user already holds is not awarded again; a repeated accept is a 400 and awards nothing (review)', async () => {
    await db.UserBadge.create({ userId: users.veteran.id, badgeId: butterfly.id, earnedAt: new Date() });
    const request = await pendingRequest(users.veteran, users.newcomer);
    const res = await respond(request, 'accept', users.newcomer);
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).newBadges, [shaped(butterfly)]);
    assert.equal((await respond(request, 'accept', users.newcomer)).status, 400);

    assert.deepEqual(await badgeNames(users.veteran), ['Social Butterfly']);
    assert.equal((await badgeEvents(users.veteran)).length, 0);
    assert.deepEqual(await badgeNames(users.newcomer), ['Social Butterfly']);
    assert.equal((await badgeEvents(users.newcomer)).length, 1);
  });

  test('an accepter who already holds the badge gets newBadges: [] (task 071)', async () => {
    await db.UserBadge.create({ userId: users.holder.id, badgeId: butterfly.id, earnedAt: new Date() });
    const request = await pendingRequest(users.seeker, users.holder);
    const res = await respond(request, 'accept', users.holder);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { message: 'Friend request accepted', newBadges: [] });
    // The requester still earns it, silently (activity feed only).
    assert.deepEqual(await badgeNames(users.seeker), ['Social Butterfly']);
  });

  test('a badge failure does not fail the accept (review)', async (t) => {
    const request = await pendingRequest(users.unlucky, users.unluckier);
    // t.mock restores both when the test ends, even if it fails.
    t.mock.method(db.Badge, 'findAll', async () => { throw new Error('badge lookup down'); });
    t.mock.method(console, 'warn', () => {});
    const res = await respond(request, 'accept', users.unluckier);
    t.mock.restoreAll();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { message: 'Friend request accepted', newBadges: [] });
    assert.equal((await db.FriendRequest.findByPk(request.id)).status, 'accepted');
    assert.deepEqual(await badgeNames(users.unlucky), []);
  });
});
