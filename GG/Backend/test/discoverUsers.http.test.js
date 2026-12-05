// HTTP tests for GET /api/v1/discover-users on the Matchmaking Service (task 028, step 5).
// The users register through the API and run only when DB_HOST is set (as in CI); they're
// deleted in `after`. Searching by `stamp` keeps other rows in the database out of the checks
// that need exact results.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-only-session-secret';
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { getProfileCustomizationOptions } = await import('../src/Service/profileValidation.js');

const hasDb = Boolean(process.env.DB_HOST);
const cfg = getProfileCustomizationOptions();
let server;
let baseUrl;

before(async () => {
  const session = (await import('express-session')).default;
  server = createApp({ sessionStore: new session.MemoryStore() }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});

const callApi = (method, path, { cookie, body } = {}) =>
  fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

const cookieFrom = (res) => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
  return raw ? raw.split(';')[0] : null;
};

describe('GET /api/v1/discover-users with MySQL', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  const stamp = `Disc${Date.now().toString(36)}${process.pid}`;
  const users = {};

  const register = async (label) => {
    const res = await callApi('POST', '/api/v1/register', {
      body: { firstName: `${stamp}${label}`, lastName: 'Test', email: `${stamp}-${label}@example.test`, password: 'Test-password-1' },
    });
    const body = await res.json();
    assert.equal(body.errorCode, 0, body.message);
    users[label] = { id: body.id, cookie: cookieFrom(res) };
  };

  const createProfile = async (label, profile) => {
    const res = await callApi('POST', '/api/v1/create-profile', {
      cookie: users[label].cookie,
      body: {
        id: users[label].id,
        target_language_proficiency: 'Beginner',
        age: 25,
        gender: 'Other',
        profession: 'Student',
        default_time_zone: 'UTC',
        visibility: 'Show',
        learning_goal: cfg.learningGoals[0],
        communication_style: cfg.communicationStyles[0],
        commitment_level: 3,
        ...profile,
      },
    });
    assert.equal((await res.json()).errorCode, 0);
  };

  /** Discover as `label`, with extra query params; returns [status, body]. */
  const discover = async (label, query = '') => {
    const res = await callApi('GET', `/api/v1/discover-users?requesterId=${users[label].id}${query}`, { cookie: users[label].cookie });
    return [res.status, await res.json()];
  };
  const ours = `&search=${encodeURIComponent(stamp)}`;

  before(async () => {
    for (const label of ['viewer', 'swap', 'oneway', 'far', 'incomplete']) await register(label);
    await createProfile('viewer', { native_language: 'Korean', target_language: 'English' });
    await createProfile('swap', { native_language: 'English', target_language: 'Korean' });
    await createProfile('oneway', { native_language: 'English', target_language: 'Japanese', learning_goal: cfg.learningGoals[1] });
    await createProfile('far', {
      native_language: 'Spanish', target_language: 'French', learning_goal: cfg.learningGoals[1],
      communication_style: cfg.communicationStyles[1], commitment_level: 1,
    });
  });

  after(async () => {
    for (const u of Object.values(users)) {
      await callApi('DELETE', `/api/v1/delete-user/${u.id}`, { cookie: u.cookie });
    }
  });

  test('every row has score (0–100), matchScore === score and at least one reason', async () => {
    const [status, body] = await discover('viewer');
    assert.equal(status, 200);
    assert.ok(body.data.length >= 3);
    for (const row of body.data) {
      assert.ok(Number.isInteger(row.score) && row.score >= 0 && row.score <= 100, `row ${row.id}: ${row.score}`);
      assert.equal(row.matchScore, row.score);
      assert.ok(Array.isArray(row.reasons) && row.reasons.length > 0, `row ${row.id} has a reason`);
      for (const reason of row.reasons) assert.equal(typeof reason.key, 'string');
    }
  });

  test('best match order, the existing fields and no private ones', async () => {
    const [, body] = await discover('viewer', ours);
    assert.deepEqual(body.data.map((r) => r.id), [users.swap.id, users.oneway.id, users.far.id]);
    const swap = body.data[0];
    assert.deepEqual(swap.reasons[0], { key: 'languageSwap' });
    for (const field of ['id', 'firstName', 'lastName', 'profileImage', 'native_language', 'target_language',
      'target_language_proficiency', 'bio', 'badgeCount', 'badgeIcons', 'interestNames', 'learning_goal', 'level']) {
      assert.ok(field in swap, `keeps ${field}`);
    }
    assert.equal('preferred_partner_gender' in swap, false);
    assert.equal('email' in swap, false, 'email is never public (task 042)');
    assert.deepEqual(body.data[2].reasons, [{ key: 'speaks', params: { language: 'Spanish' } }]);
  });

  test('sort=name and the learningGoal filter still work', async () => {
    const [, byName] = await discover('viewer', `${ours}&sort=name`);
    assert.deepEqual(byName.data.map((r) => r.id), [users.far.id, users.oneway.id, users.swap.id]);
    const [, filtered] = await discover('viewer', `${ours}&learningGoal=${encodeURIComponent(cfg.learningGoals[1])}`);
    assert.deepEqual(filtered.data.map((r) => r.id).sort(), [users.far.id, users.oneway.id].sort());
  });

  test('an invalid filter → 400; an incomplete profile → 403 PROFILE_INCOMPLETE', async () => {
    const [badStatus] = await discover('viewer', '&learningGoal=Not%20a%20goal');
    assert.equal(badStatus, 400);
    const [status, body] = await discover('incomplete');
    assert.equal(status, 403);
    assert.equal(body.code, 'PROFILE_INCOMPLETE');
  });

  test('a failure is a 500 without the raw error text (task 042)', async (t) => {
    t.mock.method(pool, 'execute', async () => { throw new Error('ER_SECRET_TABLE_NAME in SELECT ...'); });
    t.mock.method(console, 'error', () => {});
    const [status, body] = await discover('viewer');
    assert.equal(status, 500);
    assert.deepEqual(body, { message: 'Error discovering users' });
  });

  test('someone else\'s requesterId is still rejected', async () => {
    const res = await callApi('GET', `/api/v1/discover-users?requesterId=${users.swap.id}`, { cookie: users.viewer.cookie });
    assert.equal(res.status, 403);
  });

  // Last in this block: it adds two users that match `ours`.
  test('a declined request starts a 24 h cooldown: hidden both ways, no re-send; visible again after (D6KELE-37)', async () => {
    for (const label of ['asker', 'decliner']) await register(label);
    await createProfile('asker', { native_language: 'Korean', target_language: 'English' });
    await createProfile('decliner', { native_language: 'English', target_language: 'Korean' });
    const ids = (await discover('asker', ours))[1].data.map((row) => row.id);
    assert.ok(ids.includes(users.decliner.id), 'visible before the request');

    const send = () => callApi('POST', '/api/v1/addTrueFriend', {
      cookie: users.asker.cookie, body: { userId1: users.asker.id, userId2: users.decliner.id },
    });
    assert.equal((await send()).status, 201);
    const request = await db.FriendRequest.findOne({
      where: { requesterId: users.asker.id, recipientId: users.decliner.id },
    });
    try {
      const declined = await callApi('PUT', `/api/v1/friendRequests/${request.id}/reject`, {
        cookie: users.decliner.cookie, body: { userId: users.decliner.id },
      });
      assert.equal(declined.status, 200);
      await request.reload();
      assert.equal(request.status, 'rejected');
      assert.ok(request.blockedUntil, 'blockedUntil is set');

      const askerSees = (await discover('asker', ours))[1].data.map((row) => row.id);
      const declinerSees = (await discover('decliner', ours))[1].data.map((row) => row.id);
      assert.ok(!askerSees.includes(users.decliner.id), 'the decliner is hidden from the asker');
      assert.ok(!declinerSees.includes(users.asker.id), 'the asker is hidden from the decliner');

      const again = await send();
      assert.equal(again.status, 429);
      assert.equal((await again.json()).code, 'DECLINE_COOLDOWN');

      // Once the cooldown is over, both see each other and a new request goes through.
      await db.sequelize.query('UPDATE FriendRequest SET blockedUntil = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', {
        replacements: [request.id],
      });
      assert.ok((await discover('asker', ours))[1].data.some((row) => row.id === users.decliner.id));
      assert.equal((await send()).status, 201);
    } finally {
      await db.FriendRequest.destroy({ where: { id: request.id } });
    }
  });
});
