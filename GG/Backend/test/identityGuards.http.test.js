// HTTP tests for the per-route identity guards (tasks/001-session-auth.md, 001b; plan Appendix A).
// Logged in as A, every route that takes the acting user's id must answer 403 FORBIDDEN when
// that id is B. The guard runs before the handler, so these need no database.
// The "A acting as A is not blocked" cases reach the handlers and run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;
// Imported after SESSION_SECRET is set (static imports would run first).
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');

const hasDb = Boolean(process.env.DB_HOST);
const store = new session.MemoryStore();
let server;
let baseUrl;

before(async () => {
  server = createApp({ sessionStore: store }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  // Open DB pools would keep the test process alive.
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});

/** A plain-object body is sent as JSON; a FormData body as multipart (fetch sets the boundary). */
const callApi = (method, path, { cookie, body } = {}) => {
  const isForm = body instanceof FormData;
  return fetch(baseUrl + path, {
    method,
    headers: {
      ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined || isForm ? body : JSON.stringify(body),
  });
};

/** Multipart body; the guard must read these fields after multer has parsed them. */
const form = (fields, { image = false } = {}) => {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.append(key, String(value));
  // multer's fileFilter only checks the extension, so a few bytes named .png are stored.
  if (image) fd.append('image', new Blob([Uint8Array.of(0x89, 0x50, 0x4e, 0x47)], { type: 'image/png' }), 'guard-test.png');
  return fd;
};

/** Puts a session for `userId` straight into the store; returns its signed cookie. */
const seedSession = async (userId) => {
  const sid = crypto.randomUUID();
  const sess = {
    cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: '/' },
    userId,
  };
  await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
  // Same signing as express-session (cookie-signature): "s:<sid>.<base64 HMAC-SHA256 without padding>"
  const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
};

const A = 101;
const B = 202;
// Ids that match no row, so the "A as A" cases reach the handler without changing data.
const NO_ROW = 999999999;

// [method, path, body] where the acting user is B.
const actingAsB = {
  'accept/decline/reject (D6KELE-51)': [
    ['PUT', `/api/v1/friendRequests/${NO_ROW}/accept`, { userId: B }],
    ['PUT', `/api/v1/friendRequests/${NO_ROW}/reject`, { userId: B }],
    ['PUT', `/api/challenges/${NO_ROW}/accept`, { userId: B }],
    ['PUT', `/api/challenges/${NO_ROW}/decline`, { userId: B }],
    ['POST', `/api/teams/invites/${NO_ROW}/accept`, { userId: B }],
    ['POST', `/api/teams/invites/${NO_ROW}/decline`, { userId: B }],
  ],
  'api.js: account and friends': [
    ['GET', `/api/v1/discover-users?requesterId=${B}`],
    ['GET', `/api/v1/friends/${B}`],
    ['GET', `/api/v1/friends-leaderboard/${B}`],
    ['GET', `/api/v1/friendRequests/${B}`],
    ['POST', '/api/v1/addTrueFriend', { userId1: B, userId2: NO_ROW }],
    ['DELETE', '/api/v1/removeTrueFriend', { userId1: B, userId2: NO_ROW }],
    ['POST', '/api/v1/addToFriendsList', { userId: B, friendsList: [] }],
    ['GET', `/api/v1/getFriendsList?id=${B}`],
  ],
  'api.js: interests and availability': [
    ['POST', `/api/v1/users/${B}/interests`, { interest: 1 }],
    ['PUT', `/api/v1/users/${B}/interests`, { interest_ids: [] }],
    ['DELETE', `/api/v1/users/${B}/interests/1`],
    ['POST', `/api/v1/users/${B}/availability`, { slots: [] }],
    ['PUT', `/api/v1/users/${B}/availability`, { slots: [] }],
    ['DELETE', `/api/v1/users/${B}/availability/1`],
  ],
  'api.js: meetings': [
    ['GET', `/api/v1/meetings/${B}`],
    ['POST', '/api/v1/createMeeting', { user1_id: B, user2_id: A, day_of_week: 'Monday', start_time: '10:00', end_time: '11:00' }],
    ['DELETE', '/api/v1/deleteMeeting', { user1_id: B, user2_id: NO_ROW, day_of_week: 'Monday', start_time: '10:00' }],
    ['PUT', '/api/v1/moveMeeting', { meetingId: NO_ROW, userId: B, day_of_week: 'Monday', start_time: '10:00', end_time: '11:00' }],
  ],
  'api.js: postcards': [
    ['POST', '/api/v1/postcards', { senderId: B, receiverId: A, message: 'hi' }],
    ['GET', `/api/v1/postcards/received/${B}`],
    ['GET', `/api/v1/postcards/sent/${B}`],
    ['PUT', `/api/v1/postcards/${NO_ROW}/read`, { userId: B }],
    ['DELETE', `/api/v1/postcards/${NO_ROW}`, { userId: B }],
    ['GET', `/api/v1/postcards/limit/${B}/${A}`],
    ['GET', `/api/v1/postcards/recent-media/${B}`],
  ],
  'api.js: AI assistant, transcripts': [
    ['POST', '/api/v1/ai-assistant/chat', form({ userId: B, message: 'hi' })],
    ['POST', '/api/v1/ai-assistant/save', { userId: B }],
    ['POST', '/api/v1/ai-assistant/load', { userId: B }],
    ['POST', '/api/v1/ai-assistant/clear', { userId: B }],
    ['GET', `/api/v1/ai-assistant/conversation/${B}`],
    ['GET', `/api/v1/ai-assistant/history/${B}`],
    ['GET', `/api/v1/getTranscripts/${B}`],
  ],
  'games': [
    ['POST', '/api/games/submit', { userId: B, gameType: 'term-matching', score: 1, totalQuestions: 1 }],
    ['POST', '/api/games/award-xp', { userId: B, xpAmount: 10 }],
    ['GET', `/api/games/sessions/${B}`],
    ...['term-matching', 'grammar-quiz', 'pronunciation-drill'].flatMap((game) => [
      ['POST', `/api/games/${game}/start`, { userId: B }],
      ['POST', `/api/games/${game}/submit`, { userId: B }],
    ]),
  ],
  'challenges': [
    ['GET', `/api/challenges/friends/${B}`],
    ['POST', '/api/challenges', { challengerId: B, challengedId: A, gameType: 'term-matching' }],
    ['POST', `/api/challenges/${NO_ROW}/submit-score`, { userId: B, score: 1 }],
    ['DELETE', `/api/challenges/${NO_ROW}`, { userId: B }],
  ],
  'teams': [
    ['POST', '/api/teams/create', { userId: B, teamName: 'x' }],
    ['POST', '/api/teams/join', { userId: B, inviteCode: 'x' }],
    ['PUT', '/api/teams/update', { userId: B, teamName: 'x' }],
    ['DELETE', '/api/teams/kick', { ownerId: B, targetUserId: NO_ROW }],
    ['DELETE', '/api/teams/leave', { userId: B }],
    ['DELETE', '/api/teams/disband', { ownerId: B }],
    ['GET', `/api/teams/matchmake/${B}`],
    ['GET', `/api/teams/current-match/${B}`],
    ['POST', '/api/teams/end-match', { userId: B }],
    ['POST', '/api/teams/invite', { ownerId: B }],
    ['POST', '/api/teams/send-invite', { inviterId: B, inviteeId: A }],
    ['GET', `/api/teams/invites/${B}`],
  ],
  'quests': [
    ['GET', `/api/quests/user/${B}`],
    ['POST', '/api/quests/user/increment', { userId: B, gameType: 'term-matching' }],
    ['POST', '/api/quests/team/increment', { userId: B, gameType: 'term-matching' }],
  ],
  'badges': [
    ['POST', `/api/badges/user/${B}/check`],
  ],
  'uploads (multipart: guard after multer)': [
    ['POST', '/api/upload/profile', form({ userId: B })],
    ['DELETE', '/api/upload/profile', { userId: B }],
    ['POST', '/api/upload/team', form({ userId: B })],
    ['DELETE', '/api/upload/team', { userId: B }],
    ['POST', '/api/upload/postcard', form({ userId: B })],
  ],
  'call invites': [
    ['POST', '/api/v1/call-invite', { callerId: B, calleeId: A, channelId: 'x' }],
    ['GET', `/api/v1/call-invite/incoming/${B}`],
    ['POST', `/api/v1/call-invite/${NO_ROW}/accept`, { userId: B }],
    ['POST', `/api/v1/call-invite/${NO_ROW}/decline`, { userId: B }],
    ['POST', `/api/v1/call-invite/${NO_ROW}/cancel`, { userId: B }],
  ],
};

// [method, path, body] where the acting user is A; must not be stopped by a guard.
// Postcard and call-invite routes are left out: PostcardModel and VideoCallInvite have no migration
// yet (docs/development.md, known gaps), so on a migrated DB they 500 after the guard passes.
// Their guards are still covered by actingAsB above.
// TODO: add the postcard and call-invite cases back once PostcardModel and VideoCallInvite have migrations.
const actingAsSelf = [
  ['PUT', `/api/v1/friendRequests/${NO_ROW}/accept`, { userId: A }],
  ['PUT', `/api/challenges/${NO_ROW}/decline`, { userId: A }],
  ['POST', `/api/teams/invites/${NO_ROW}/decline`, { userId: A }],
  ['GET', `/api/v1/friends/${A}`],
  ['GET', `/api/v1/meetings/${A}`],
  // Either side of a meeting may delete it (selfAny).
  ['DELETE', '/api/v1/deleteMeeting', { user1_id: NO_ROW, user2_id: A, day_of_week: 'Monday', start_time: '10:00' }],
  ['GET', `/api/v1/users/${B}/availability`], // OTHER: reading a partner's availability stays open
  ['GET', `/api/v1/users/${B}/interests`], // OTHER
  ['GET', `/api/games/sessions/${A}`],
  ['GET', `/api/games/user-stats/${B}`], // OTHER: another user's game profile
  ['GET', `/api/challenges/friends/${A}`],
  ['GET', `/api/challenges/user/${B}`], // OTHER: another user's game profile
  ['GET', `/api/challenges/user/${B}/stats`], // OTHER
  ['GET', `/api/teams/invites/${A}`],
  ['GET', `/api/teams/my-team/${B}`], // OTHER: another user's game profile
  ['GET', `/api/badges/user/${B}`], // OTHER: another user's game profile
  ['GET', `/api/badges/user/${B}/all`], // OTHER
];

describe('logged in as A, acting as B → 403', () => {
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const [group, routes] of Object.entries(actingAsB)) {
    describe(group, () => {
      for (const [method, path, body] of routes) {
        test(`${method} ${path}`, async () => {
          const res = await callApi(method, path, { cookie, body });
          assert.equal(res.status, 403);
          assert.equal((await res.json()).code, 'FORBIDDEN');
        });
      }
    });
  }
});

// self()/selfAny() skip a field that isn't in the request, so these leave the guarded field out
// (or put B only in the other field) and check the request still fails without changing anything.
// [method, path, body, expected status]; all are answered before any DB access.
const guardedFieldMissing = [
  ['PUT', `/api/v1/friendRequests/${NO_ROW}/accept`, {}, 400],
  ['POST', `/api/teams/invites/${NO_ROW}/accept`, {}, 400],
  ['DELETE', '/api/v1/removeTrueFriend', {}, 400],
  ['DELETE', '/api/v1/removeTrueFriend', { userId1: B }, 403],
  ['DELETE', '/api/v1/removeTrueFriend', { userId2: B }, 403],
  ['DELETE', '/api/v1/deleteMeeting', { day_of_week: 'Monday', start_time: '10:00' }, 400],
  ['DELETE', '/api/v1/deleteMeeting', { user2_id: B, day_of_week: 'Monday', start_time: '10:00' }, 403],
  ['POST', '/api/upload/profile', form({}, { image: true }), 400],
  ['POST', '/api/upload/team', form({}, { image: true }), 400],
  ['POST', '/api/upload/postcard', form({}, { image: true }), 400],
];

describe('logged in as A, guarded field missing → rejected', () => {
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const [method, path, body, expected] of guardedFieldMissing) {
    test(`${method} ${path} ${body instanceof FormData ? '(multipart, no userId)' : JSON.stringify(body)}`, async () => {
      const res = await callApi(method, path, { cookie, body });
      assert.equal(res.status, expected);
    });
  }
});

// multer stores the file before the guard runs; a rejected upload must not leave it on disk.
describe('logged in as A, upload as B → 403 and no file left', () => {
  const uploadsDir = new URL('../src/uploads/', import.meta.url);
  const listUploads = () => (fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir).sort() : []);
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const route of ['profile', 'team', 'postcard']) {
    test(`POST /api/upload/${route}`, async () => {
      const filesBefore = listUploads();
      const res = await callApi('POST', `/api/upload/${route}`, { cookie, body: form({ userId: B }, { image: true }) });
      assert.equal(res.status, 403);
      assert.deepEqual(listUploads(), filesBefore);
    });
  }
});

// Removed in 001b (and task 009): unused by the SPA, and each exposed or changed another user's data
// (createFriends guarded a field its handler never read; user-names returned password hashes).
const removedRoutes = [
  ['POST', `/createFriends/${A}/${A}`, { user1_ID: B, user2_ID: NO_ROW }],
  ['POST', '/findFriends', { id: B }],
  ['POST', '/Dashboard', { id: B }],
  ['POST', '/api/addFriend', {}],
  ['GET', '/api/v1/user-names'],
  ['GET', `/api/v1/user-names?requesterId=${A}`],
  // Removed in task 009 (D6KELE-19): replaced by GET /api/dashboard/summary.
  ['GET', `/api/v1/dashboard/${B}`],
  // Removed in task 044 (D6KELE-73): no callers, and they returned other users' whole profile rows.
  ['GET', `/api/findMatch/${A}/English/Korean`],
  ['GET', `/api/getProfile/${B}`],
  ['GET', '/api/v1/user-preferences'],
];

describe('logged in as A, removed legacy routes → 404', () => {
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const [method, path, body] of removedRoutes) {
    test(`${method} ${path}`, async () => {
      const res = await callApi(method, path, { cookie, body });
      assert.equal(res.status, 404);
    });
  }
});

describe('logged in as A, acting as A is not blocked', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  let cookie;
  before(async () => {
    cookie = await seedSession(A);
  });

  for (const [method, path, body] of actingAsSelf) {
    test(`${method} ${path}`, async () => {
      const res = await callApi(method, path, { cookie, body });
      const json = await res.json().catch(() => ({}));
      // Handlers may answer 400/404 for the missing row; the guard's FORBIDDEN or a 5xx is a failure.
      assert.notEqual(json.code, 'FORBIDDEN', `${res.status} ${JSON.stringify(json)}`);
      assert.ok(res.status < 500, `${res.status} ${JSON.stringify(json)}`);
    });
  }
});

describe('removeTrueFriend records the session user', { skip: hasDb ? false : 'DB_HOST not set; runs in CI' }, () => {
  // FriendsModel references UserProfile, so this creates its own two users and profiles. Picking
  // existing profiles could grab another test file's temporary users while that file deletes them
  // (D6KELE-56), and a fresh sample DB has no such pair, so the test used to skip.
  const created = []; // every user id, recorded as soon as it exists, so `after` can always delete it
  let pair;
  before(async () => {
    for (const label of ['Caller', 'Partner']) {
      const user = await db.UserAccount.create({
        email: `test+${crypto.randomUUID()}@example.com`,
        firstName: `Guard${label}`,
        lastName: 'Test',
      });
      created.push(user.id);
      // The model, not a raw INSERT, so a new column with a default doesn't break this (PR #42 review).
      await db.UserProfile.create({ id: user.id, profession: 'Student', default_time_zone: 'UTC' });
    }
    pair = [...created].sort((x, y) => x - y);
  });
  after(async () => {
    if (created.length === 0) return;
    const ids = created.join(', '); // integers from the DB
    // Each delete runs even if an earlier one fails, so a lock timeout can't leave the users behind.
    // The handler writes only FriendsModel and FriendRequest rows; the session lives in the memory store.
    const failures = [];
    for (const remove of [
      () => pool.query(`DELETE FROM FriendsModel WHERE user1_ID IN (${ids}) OR user2_ID IN (${ids})`),
      () => pool.query(`DELETE FROM FriendRequest WHERE pairUser1Id IN (${ids}) OR pairUser2Id IN (${ids})`),
      () => db.UserProfile.destroy({ where: { id: created } }),
      () => db.UserAccount.destroy({ where: { id: created } }),
    ]) {
      try {
        await remove();
      } catch (err) {
        failures.push(err);
      }
    }
    if (failures.length) throw new AggregateError(failures, `cleanup failed for test users ${ids}`);
  });

  test('the caller sends the partner as userId1: the row says the caller removed it', async () => {
    const [caller, partner] = pair;
    await pool.execute('INSERT INTO FriendsModel (user1_ID, user2_ID) VALUES (?, ?)', pair);
    const cookie = await seedSession(caller);
    const res = await callApi('DELETE', '/api/v1/removeTrueFriend', { cookie, body: { userId1: partner, userId2: caller } });
    assert.equal(res.status, 200);
    const [rows] = await pool.execute(
      'SELECT requesterId, recipientId, lastActionBy FROM FriendRequest WHERE pairUser1Id = ? AND pairUser2Id = ?',
      pair,
    );
    assert.deepEqual({ ...rows[0] }, { requesterId: caller, recipientId: partner, lastActionBy: caller });
  });
});
