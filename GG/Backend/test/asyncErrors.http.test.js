// HTTP tests for the async error safety net (task 082, D6KELE-74). Each handler the ticket listed is
// made to fail with a stubbed DB call: the response is the generic 500 with no error text, and the
// server answers the next request. No database needed.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { default: userService } = await import('../src/Service/userService.js');

const GENERIC_500 = { message: 'Internal server error' };
const DETAIL = 'SECRET_DB_DETAIL';
const boom = async () => {
  const err = new Error(DETAIL);
  err.sql = 'SELECT SECRET_SQL';
  throw err;
};

const store = new session.MemoryStore();
let server;
let baseUrl;

const seedSession = async (userId) => {
  const sid = crypto.randomUUID();
  const sess = {
    cookie: { originalMaxAge: 3600000, expires: new Date(Date.now() + 3600000).toISOString(), httpOnly: true, path: '/' },
    userId,
  };
  await new Promise((resolve, reject) => store.set(sid, sess, (err) => (err ? reject(err) : resolve())));
  const signature = crypto.createHmac('sha256', SECRET).update(sid).digest('base64').replace(/=+$/, '');
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(`s:${sid}.${signature}`)}`;
};

const send = (method, path, cookie, body, { raw = false } = {}) =>
  fetch(baseUrl + path, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

/** The generic 500 with no error text, and the server still answers. */
const assertGeneric500 = async (res) => {
  assert.equal(res.status, 500);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text), GENERIC_500);
  assert.ok(!text.includes(DETAIL));
  assert.equal((await send('GET', '/api/health')).status, 200);
};

before(async () => {
  server = createApp({ sessionStore: store }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  await db.sequelize.close().catch(() => {});
  await pool?.end?.().catch(() => {});
});

describe('handlers that used to crash the process (AC1)', () => {
  const ME = 920001;
  const CHAT_ID = 920002;

  test('POST /Translator', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(db.UserTranslations, 'create', boom);
    await assertGeneric500(await send('POST', '/Translator', await seedSession(ME), { en: 'hi', ko: '안녕' }));
  });

  test('GET /api/v1/getTranscripts/:userId', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(db.TranscriptUser, 'findAll', boom);
    await assertGeneric500(await send('GET', `/api/v1/getTranscripts/${ME}`, await seedSession(ME)));
  });

  test('GET /populateData outside production', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(userService, 'handleDataPopulation', boom);
    await assertGeneric500(await send('GET', '/populateData', await seedSession(ME)));
  });

  test('parseConversation no longer returns the error message', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(db.ChatModel, 'findByPk', boom);
    await assertGeneric500(await send('POST', `/api/v1/assistant/parse/${CHAT_ID}`, await seedSession(ME), { userId: ME }));
  });
});

describe('other responses are unchanged (AC2)', () => {
  const ME = 920011;
  const OTHER = 920012;
  const CHAT_ID = 920013;

  test('POST /Translator still saves and answers 200', async (t) => {
    t.mock.method(console, 'log', () => {});
    const create = t.mock.method(db.UserTranslations, 'create', async (row) => row);
    const res = await send('POST', '/Translator', await seedSession(ME), { en: 'hi', ko: '안녕' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { errorCode: 0, message: 'Translation saved', user: {} });
    assert.equal(create.mock.callCount(), 1);
  });

  test('GET /api/v1/getTranscripts/:userId still lists transcripts', async (t) => {
    t.mock.method(db.TranscriptUser, 'findAll', async () => [{ Transcript: { id: 1 } }]);
    const res = await send('GET', `/api/v1/getTranscripts/${ME}`, await seedSession(ME));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { message: 'Transcripts retrieved', messageData: [{ id: 1 }] });
  });

  test("parseConversation keeps its 403 and 404 messages", async (t) => {
    const findByPk = t.mock.method(db.ChatModel, 'findByPk', async () => null);
    const missing = await send('POST', `/api/v1/assistant/parse/${CHAT_ID}`, await seedSession(ME), { userId: ME });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { message: 'Chat not found' });

    findByPk.mock.mockImplementation(async () => ({ id: CHAT_ID, senderId: OTHER, receiverId: OTHER + 1 }));
    const forbidden = await send('POST', `/api/v1/assistant/parse/${CHAT_ID}`, await seedSession(ME), { userId: ME });
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { message: 'Forbidden: not a participant of this chat' });
  });

  test('GET /populateData answers when done, and is 403 in production (D3)', async (t) => {
    const populate = t.mock.method(userService, 'handleDataPopulation', async () => ({}));
    const cookie = await seedSession(ME);
    const res = await send('GET', '/populateData', cookie);
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { message: 'Sample users created', created: 100 });
    assert.equal(populate.mock.callCount(), 100);

    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prod = await send('GET', '/populateData', cookie);
      assert.equal(prod.status, 403);
      assert.equal(populate.mock.callCount(), 100, 'nothing created in production');
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  test('malformed JSON is still a 400, now without the parser message', async () => {
    const res = await send('POST', '/Translator', await seedSession(ME), '{"en": ', { raw: true });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { message: 'Bad Request' });
  });
});
