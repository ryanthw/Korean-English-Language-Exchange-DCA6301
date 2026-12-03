// HTTP tests for chat and message error handling (task 034, D6KELE-60). An uncaught error in these
// async handlers used to end the Node process. Failures are stubbed, so most cases need no database.
// Every request has a timeout: a handler that never answers fails its test instead of hanging.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { inspect } from 'node:util';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { default: chatController } = await import('../src/controller/chatController.js');
const { default: messageController } = await import('../src/controller/messageController.js');

const GENERIC_500 = { message: 'Internal server error' };
const DETAIL = 'SECRET_DB_DETAIL';
const SQL = 'INSERT INTO MessageModel VALUES (SECRET_MESSAGE_TEXT)';

// Like a Sequelize database error: a message, plus the SQL that must never be logged or returned.
const boom = async () => {
  const err = new Error(DETAIL);
  err.sql = SQL;
  throw err;
};

const store = new session.MemoryStore();
let server;
let baseUrl;

/** Puts a session for `userId` straight into the store; returns its signed cookie. */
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

const send = (method, path, cookie, body) =>
  fetch(baseUrl + path, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });

/** The response is the generic 500, and the server still answers the next request. */
const assertGeneric500 = async (res) => {
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), GENERIC_500);
  const next = await send('GET', '/api/health');
  assert.equal(next.status, 200);
};

/** Silences console.error and returns a check that nothing logged contains the SQL. */
const captureErrorLog = (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  return () => {
    assert.ok(logged.mock.callCount() > 0, 'the failure is logged server-side');
    // inspect, not String(): logging the whole error object would print its .sql, and String() hides that.
    const text = logged.mock.calls.map((call) => inspect(call.arguments)).join('\n');
    assert.ok(text.includes(DETAIL), 'the log says what failed');
    assert.ok(!text.includes('SECRET_MESSAGE_TEXT'), 'the log has no SQL or message text');
  };
};

/** A fake Express response, for handlers that no route reaches. */
const fakeRes = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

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

describe('message and chat endpoints when the database fails', () => {
  const ME = 910001;
  const OTHER = 910002;
  const CHAT_ID = 910003;
  const chatRow = { id: CHAT_ID, senderId: ME, receiverId: OTHER };
  const asParticipant = (t) => t.mock.method(db.ChatModel, 'findByPk', async () => chatRow);
  const message = { chatId: CHAT_ID, senderId: ME, text: 'hello' };

  test('a failing insert returns the generic 500 on POST /api/v1/messages (AC1)', async (t) => {
    const checkLog = captureErrorLog(t);
    asParticipant(t);
    t.mock.method(db.MessageModel, 'create', boom);
    await assertGeneric500(await send('POST', '/api/v1/messages', await seedSession(ME), message));
    checkLog();
  });

  test('a failing insert returns the generic 500 on legacy POST /Message (AC1)', async (t) => {
    const checkLog = captureErrorLog(t);
    asParticipant(t);
    t.mock.method(db.MessageModel, 'create', boom);
    await assertGeneric500(await send('POST', '/Message', await seedSession(ME), message));
    checkLog();
  });

  test('a failing read returns the generic 500 on GET /api/v1/messages/:chatId (AC1)', async (t) => {
    const checkLog = captureErrorLog(t);
    asParticipant(t);
    t.mock.method(db.MessageModel, 'findAll', boom);
    await assertGeneric500(await send('GET', `/api/v1/messages/${CHAT_ID}`, await seedSession(ME)));
    checkLog();
  });

  test('a failing read returns the generic 500 on legacy GET /Message/:chatId (AC1)', async (t) => {
    const checkLog = captureErrorLog(t);
    asParticipant(t);
    t.mock.method(db.MessageModel, 'findAll', boom);
    await assertGeneric500(await send('GET', `/Message/${CHAT_ID}`, await seedSession(ME)));
    checkLog();
  });

  test('findMessage, which no route uses, returns the generic 500', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(db.MessageModel, 'findOne', boom);
    const res = fakeRes();
    await messageController.findMessage({ params: { chatId: CHAT_ID } }, res);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, GENERIC_500);
    checkLog();
  });

  test('a failing participant check returns the generic 500, without the raw error', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(db.ChatModel, 'findByPk', boom);
    const cookie = await seedSession(ME);
    await assertGeneric500(await send('GET', `/api/v1/messages/${CHAT_ID}`, cookie));
    await assertGeneric500(await send('POST', '/api/v1/messages', cookie, message));
    checkLog();
  });

  test('a failing createChat returns the generic 500', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(console, 'log', () => {});
    t.mock.method(db.ChatModel, 'create', boom);
    await assertGeneric500(await send('PUT', `/api/v1/createChat/${ME}/${OTHER}`, await seedSession(ME)));
    checkLog();
  });

  test('a failing findChats returns the generic 500', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(db.ChatModel, 'findAll', boom);
    await assertGeneric500(await send('GET', `/api/v1/chats/${ME}`, await seedSession(ME)));
    checkLog();
  });

  test('a failing findChat returns the generic 500', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(db.ChatModel, 'findAll', boom);
    await assertGeneric500(await send('GET', `/api/v1/conversation/${ME}/${OTHER}`, await seedSession(ME)));
    checkLog();
  });

  test('a failing privacy save returns the generic 500, without the raw error', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(db.ChatModel, 'findByPk', async () => ({ ...chatRow, save: boom }));
    const res = await send('PUT', `/api/v1/chats/${CHAT_ID}/privacy`, await seedSession(ME), { aiAccessAllowed: false });
    await assertGeneric500(res);
    checkLog();
  });

  test('a failing getChatById returns the generic 500, without the raw error', async (t) => {
    const checkLog = captureErrorLog(t);
    t.mock.method(db.ChatModel, 'findByPk', boom);
    const res = fakeRes();
    await chatController.getChatById({ params: { chatId: CHAT_ID }, user: { id: ME } }, res);
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, GENERIC_500);
    checkLog();
  });
});

// Task 083 (D6KELE-75): the controller used the model's factory, so these always returned 500.
describe('chat privacy and getChatById', () => {
  const ME = 910021;
  const OTHER = 910022;
  const OUTSIDER = 910023;
  const CHAT_ID = 910024;
  const privacyPath = `/api/v1/chats/${CHAT_ID}/privacy`;

  /** A stubbed chat row whose save() records what was saved. */
  const stubChat = (t, initial = true) => {
    const saved = [];
    const row = {
      id: CHAT_ID, senderId: ME, receiverId: OTHER, aiAccessAllowed: initial,
      async save() { saved.push(this.aiAccessAllowed); return this; },
    };
    t.mock.method(db.ChatModel, 'findByPk', async () => row);
    return saved;
  };

  test('a participant can turn AI access off and back on (AC1)', async (t) => {
    const saved = stubChat(t);
    const cookie = await seedSession(ME);

    const off = await send('PUT', privacyPath, cookie, { userId: ME, aiAccessAllowed: false });
    assert.equal(off.status, 200);
    assert.deepEqual(await off.json(), { message: 'Privacy preferences updated', data: { chatId: CHAT_ID, aiAccessAllowed: false } });

    const on = await send('PUT', privacyPath, cookie, { aiAccessAllowed: true });
    assert.equal(on.status, 200);
    assert.equal((await on.json()).data.aiAccessAllowed, true);
    assert.deepEqual(saved, [false, true]);
  });

  test('the receiver can change it too, with no userId in the body (D1)', async (t) => {
    const saved = stubChat(t);
    const res = await send('PUT', privacyPath, await seedSession(OTHER), { aiAccessAllowed: false });
    assert.equal(res.status, 200);
    assert.deepEqual(saved, [false]);
  });

  test('a missing chat is 404 and a non-participant is 403, with nothing saved (AC2)', async (t) => {
    const saved = stubChat(t);
    const forbidden = await send('PUT', privacyPath, await seedSession(OUTSIDER), { aiAccessAllowed: false });
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { message: 'Forbidden: not a participant of this chat' });

    db.ChatModel.findByPk.mock.mockImplementation(async () => null);
    const missing = await send('PUT', privacyPath, await seedSession(ME), { aiAccessAllowed: false });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { message: 'Chat not found' });
    assert.deepEqual(saved, []);
  });

  test("another user's userId in the body is 403 (self guard)", async (t) => {
    const saved = stubChat(t);
    const res = await send('PUT', privacyPath, await seedSession(OUTSIDER), { userId: ME, aiAccessAllowed: false });
    assert.equal(res.status, 403);
    assert.deepEqual(saved, []);
  });

  test('a non-boolean aiAccessAllowed or a bad chatId is 400 (D2)', async (t) => {
    const saved = stubChat(t);
    const cookie = await seedSession(ME);
    for (const body of [{ aiAccessAllowed: 'false' }, { aiAccessAllowed: 0 }, { aiAccessAllowed: null }, {}]) {
      const res = await send('PUT', privacyPath, cookie, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.deepEqual(await res.json(), { message: 'aiAccessAllowed must be true or false' });
    }
    const badId = await send('PUT', '/api/v1/chats/abc/privacy', cookie, { aiAccessAllowed: false });
    assert.equal(badId.status, 400);
    assert.deepEqual(saved, []);
  });

  test('logged out is 401', async () => {
    assert.equal((await send('PUT', privacyPath, null, { aiAccessAllowed: false })).status, 401);
  });

  test('getChatById returns the chat to a participant, 404 or 403 otherwise (D3)', async (t) => {
    const row = { id: CHAT_ID, senderId: ME, receiverId: OTHER, aiAccessAllowed: true };
    const findByPk = t.mock.method(db.ChatModel, 'findByPk', async () => row);
    const call = async (user) => {
      const res = fakeRes();
      await chatController.getChatById({ params: { chatId: String(CHAT_ID) }, user }, res);
      return res;
    };

    const ok = await call({ id: OTHER });
    assert.equal(ok.statusCode, 200);
    assert.deepEqual(ok.body, { message: 'OK', data: row });

    assert.equal((await call({ id: OUTSIDER })).statusCode, 403);
    assert.equal((await call(undefined)).statusCode, 403, 'no session is not a participant');

    findByPk.mock.mockImplementation(async () => null);
    const missing = await call({ id: ME });
    assert.equal(missing.statusCode, 404);
    assert.deepEqual(missing.body, { message: 'Chat not found' });
  });
});

describe('message and chat endpoints keep their other responses', () => {
  const ME = 910011;
  const OTHER = 910012;
  const OUTSIDER = 910013;
  const CHAT_ID = 910014;
  const chatRow = { id: CHAT_ID, senderId: ME, receiverId: OTHER };

  test('a missing chat is still 404 and a non-participant is still 403', async (t) => {
    const findByPk = t.mock.method(db.ChatModel, 'findByPk', async () => null);
    const missing = await send('GET', `/api/v1/messages/${CHAT_ID}`, await seedSession(ME));
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { message: 'Chat not found' });

    findByPk.mock.mockImplementation(async () => chatRow);
    const forbidden = await send('GET', `/api/v1/messages/${CHAT_ID}`, await seedSession(OUTSIDER));
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { message: 'Forbidden: not a participant of this chat' });
  });

  test('sending to a missing chat is still 404, and a non-participant still cannot send', async (t) => {
    const findByPk = t.mock.method(db.ChatModel, 'findByPk', async () => null);
    const create = t.mock.method(db.MessageModel, 'create', async () => assert.fail('must not save'));

    const missing = await send('POST', '/api/v1/messages', await seedSession(ME), { chatId: CHAT_ID, senderId: ME, text: 'hello' });
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { message: 'Chat not found' });

    findByPk.mock.mockImplementation(async () => chatRow);
    const forbidden = await send('POST', '/api/v1/messages', await seedSession(OUTSIDER), { chatId: CHAT_ID, senderId: OUTSIDER, text: 'hello' });
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { message: 'Forbidden: not a participant of this chat' });
    assert.equal(create.mock.callCount(), 0);
  });

  test("logged out is still 401, and another user's senderId is still 403", async () => {
    const message = { chatId: CHAT_ID, senderId: ME, text: 'hello' };
    assert.equal((await send('POST', '/api/v1/messages', null, message)).status, 401);
    assert.equal((await send('GET', `/api/v1/messages/${CHAT_ID}`)).status, 401);
    assert.equal((await send('GET', `/api/v1/chats/${ME}`)).status, 401);

    const res = await send('POST', '/api/v1/messages', await seedSession(OUTSIDER), message);
    assert.equal(res.status, 403);
  });

  test('reading messages returns them and no longer writes them to the server log (D4)', async (t) => {
    const logged = t.mock.method(console, 'log', () => {});
    t.mock.method(db.ChatModel, 'findByPk', async () => chatRow);
    const rows = [{ id: 1, chatId: CHAT_ID, senderId: ME, text: 'private text' }];
    t.mock.method(db.MessageModel, 'findAll', async () => rows);

    const res = await send('GET', `/api/v1/messages/${CHAT_ID}`, await seedSession(ME));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { message: 'Find message from a sender', chatsData: rows });
    assert.equal(logged.mock.callCount(), 0);
  });
});

describe('message and chat endpoints on a real database', { skip: !hasDb && 'DB_HOST not set' }, () => {
  const users = [];
  const chats = [];

  const createUser = async (label) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `ChatErr${label}`,
      lastName: 'Test',
    });
    users.push(user.id);
    return user;
  };

  /** Two users, a chat between them and a session for the first. */
  const setup = async () => {
    const me = await createUser('Me');
    const other = await createUser('Other');
    const chat = await db.ChatModel.create({ senderId: String(me.id), receiverId: String(other.id) });
    chats.push(chat.id);
    return { me, other, chat, cookie: await seedSession(me.id) };
  };

  const chatMessagesFor = async (userId) =>
    (await db.UserDailyActivity.sum('chatMessages', { where: { userId } })) || 0;

  after(async () => {
    if (chats.length) {
      // The v5 import's FKs don't cascade, so messages go first.
      await db.MessageModel.destroy({ where: { chatId: chats } });
      await db.ChatModel.destroy({ where: { id: chats } });
    }
    if (users.length) {
      await db.UserDailyActivity.destroy({ where: { userId: users } });
      await db.ActivityEvent.destroy({ where: { recipientId: users } });
      await db.UserAccount.destroy({ where: { id: users } });
    }
  });

  test('a normal send and read keep their status, shape and activity writers (AC2)', async () => {
    const { me, other, chat, cookie } = await setup();

    const sent = await send('POST', '/api/v1/messages', cookie, { chatId: chat.id, senderId: me.id, text: '안녕하세요' });
    assert.equal(sent.status, 200);
    const sentBody = await sent.json();
    assert.deepEqual(Object.keys(sentBody).sort(), ['message', 'messageData']);
    assert.equal(sentBody.message, 'Successfully Added!');
    assert.deepEqual(Object.keys(sentBody.messageData).sort(), ['chatId', 'createdAt', 'id', 'senderId', 'text', 'updatedAt']);
    assert.equal(sentBody.messageData.text, '안녕하세요');

    const read = await send('GET', `/api/v1/messages/${chat.id}`, cookie);
    assert.equal(read.status, 200);
    const readBody = await read.json();
    assert.deepEqual(Object.keys(readBody).sort(), ['chatsData', 'message']);
    assert.equal(readBody.message, 'Find message from a sender');
    assert.deepEqual(readBody.chatsData.map((m) => m.id), [sentBody.messageData.id]);

    assert.equal(await chatMessagesFor(me.id), 1);
    assert.equal(await chatMessagesFor(other.id), 0);
    const events = await db.ActivityEvent.findAll({ where: { recipientId: other.id, eventType: 'message' }, raw: true });
    assert.equal(events.length, 1);
    assert.equal(events[0].entityId, sentBody.messageData.id);
  });

  test('a normal chat lookup and create keep their responses', async (t) => {
    t.mock.method(console, 'log', () => {});
    const { me, other, chat, cookie } = await setup();

    const list = await send('GET', `/api/v1/chats/${me.id}`, cookie);
    assert.equal(list.status, 200);
    const listBody = await list.json();
    assert.equal(listBody.message, 'Chats found!');
    assert.deepEqual(listBody.chatsData.map((c) => c.id), [chat.id]);

    const conversation = await send('GET', `/api/v1/conversation/${me.id}/${other.id}`, cookie);
    assert.equal(conversation.status, 200);
    assert.deepEqual((await conversation.json()).chatsData.map((c) => c.id), [chat.id]);

    const created = await send('PUT', `/api/v1/createChat/${me.id}/${other.id}`, cookie);
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    assert.equal(createdBody.message, 'Chat Successfully Created!');
    chats.push(createdBody.messageData.id);
  });

  // These all ended the process before task 034. The dump's MessageModel.text is varchar(255).
  test('a message over 255 characters returns the generic 500, and the next send works', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { me, chat, cookie } = await setup();

    const exact = await send('POST', '/api/v1/messages', cookie, { chatId: chat.id, senderId: me.id, text: 'a'.repeat(255) });
    assert.equal(exact.status, 200);

    await assertGeneric500(await send('POST', '/api/v1/messages', cookie, { chatId: chat.id, senderId: me.id, text: 'a'.repeat(256) }));
    await assertGeneric500(await send('POST', '/Message', cookie, { chatId: chat.id, senderId: me.id, text: 'a'.repeat(5000) }));

    const next = await send('POST', '/api/v1/messages', cookie, { chatId: chat.id, senderId: me.id, text: 'still here' });
    assert.equal(next.status, 200);
    assert.equal(await db.MessageModel.count({ where: { chatId: chat.id } }), 2, 'the failed sends saved nothing');
  });

  test('malformed sends return the generic 500', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { me, chat, cookie } = await setup();
    await assertGeneric500(await send('POST', '/api/v1/messages', cookie, { chatId: chat.id, senderId: me.id, text: { a: 1 } }));
    await assertGeneric500(await send('POST', '/api/v1/messages', cookie, { chatId: chat.id, text: 'no sender' }));
    assert.equal(await db.MessageModel.count({ where: { chatId: chat.id } }), 0);
  });

  test('legacy POST /Chat returns the generic 500', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(console, 'log', () => {});
    const { me, other, cookie } = await setup();
    await assertGeneric500(await send('POST', '/Chat', cookie, { senderId: me.id, receiverId: other.id }));
  });
  test('a participant saves aiAccessAllowed through the route (task 083, AC1)', async () => {
    const { chat, cookie } = await setup();
    const res = await send('PUT', `/api/v1/chats/${chat.id}/privacy`, cookie, { aiAccessAllowed: false });
    assert.equal(res.status, 200);
    await chat.reload();
    assert.equal(chat.aiAccessAllowed, false);
  });
});
