// HTTP tests for the daily AI limit on the v5 endpoints (task 040; D6KELE-65).
// Gemini is always mocked (GenerativeModel.prototype.generateContent): tests never call it.
// 401 cases need no database; everything else runs only when DB_HOST is set.
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;
process.env.GEMINI_API_KEY = 'test-only-gemini-key'; // controllers answer 503 without one
delete process.env.AI_DAILY_OTHER_CALLS; // use the default (20)

const hasDb = Boolean(process.env.DB_HOST);
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { default: llmGateway } = await import('../src/Service/llmGateway.js');
const { localDateFor } = await import('../src/Service/localDate.js');
const { GoogleGenerativeAI } = await import('@google/generative-ai');

const TIME_ZONE = 'Asia/Seoul';
const LIMIT = 20;
const CLASSIFY_JSON = '{"schedule":false,"summarize":false,"partnerMatch":false,"targetName":null,"zodiac":null,"mbti":null}';

describe('AI limit on the v5 endpoints', () => {
  const store = new session.MemoryStore();
  let server;
  let baseUrl;
  const users = {};
  let geminiCalls = 0;
  let geminiFails = false;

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

  const call = async (method, path, { as, json, form } = {}) => {
    const headers = {};
    if (as) headers.Cookie = users[as].cookie;
    if (json !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: json !== undefined ? JSON.stringify(json) : form,
    });
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: res.status, body, headers: res.headers };
  };

  const translate = (as, extra = {}) => call('POST', '/api/v1/translate', { as, json: { text: 'hello', from: 'en', to: 'ko', ...extra } });
  const chat = (as, extra = {}) => call('POST', '/api/v1/ai-assistant/chat', { as, json: { message: 'hi', userId: users[as].account.id, ...extra } });
  const chatAudio = (as) => {
    const form = new FormData();
    form.append('userId', String(users[as].account.id));
    form.append('audioFile', new Blob(['fake-audio'], { type: 'audio/webm' }), 'a.webm');
    return call('POST', '/api/v1/ai-assistant/chat', { as, form });
  };
  const startTutor = (as) => call('POST', '/api/tutor/sessions', { as, json: { scenarioId: null } });

  const todayCount = async (name) => {
    const row = await db.UserDailyActivity.findOne({
      where: { userId: users[name].account.id, activityDate: localDateFor(new Date(), TIME_ZONE) },
      raw: true,
    });
    return row?.aiOtherCalls ?? 0;
  };

  const setCount = async (name, aiOtherCalls) => {
    const userId = users[name].account.id;
    const activityDate = localDateFor(new Date(), TIME_ZONE);
    const [row] = await db.UserDailyActivity.findOrCreate({ where: { userId, activityDate }, defaults: { userId, activityDate } });
    await row.update({ aiOtherCalls });
  };

  const makeUser = async (name) => {
    const account = await db.UserAccount.create({
      email: `test+ailimit-${name}-${crypto.randomUUID()}@example.com`,
      password: 'x',
      firstName: `Limit${name}`,
      lastName: 'Test',
    });
    await db.UserProfile.create({
      id: account.id, profession: 'Student', default_time_zone: TIME_ZONE,
      native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Beginner',
    });
    users[name] = { account, cookie: await seedSession(account.id) };
  };

  const assertLimited = (res) => {
    assert.equal(res.status, 429);
    assert.equal(res.body.code, 'RATE_LIMITED');
    assert.equal(res.body.scope, 'user');
    assert.equal(typeof res.body.message, 'string');
    assert.ok(Number.isInteger(res.body.retryAfterSeconds) && res.body.retryAfterSeconds > 0 && res.body.retryAfterSeconds <= 86400);
    assert.equal(res.headers.get('retry-after'), String(res.body.retryAfterSeconds));
  };

  before(async () => {
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const proto = Object.getPrototypeOf(new GoogleGenerativeAI('x').getGenerativeModel({ model: 'm' }));
    mock.method(proto, 'generateContent', async (input) => {
      geminiCalls += 1;
      if (geminiFails) throw new Error('boom');
      const prompt = JSON.stringify(input);
      const text = prompt.includes('You classify ONE') ? CLASSIFY_JSON : prompt.includes('pronunciation') ? 'no' : prompt.includes('Translate the text') ? '안녕하세요' : 'Hello there';
      return { response: { text: () => text } };
    });
    mock.method(llmGateway, 'generateTutorTurn', async () => ({
      reply: '어서 오세요!', correctedText: null, feedback: [], newVocabulary: [], usedVocabulary: [],
      contextSummary: null, tokenCount: 10, model: 'fake-model',
    }));

    if (!hasDb) return;
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) await makeUser(name);
  });

  beforeEach(() => {
    geminiCalls = 0;
    geminiFails = false;
  });

  after(async () => {
    mock.restoreAll();
    server?.close();
    if (hasDb) {
      const ids = Object.values(users).map((u) => u.account.id);
      await db.UserProfile.destroy({ where: { id: ids } });
      await db.UserAccount.destroy({ where: { id: ids } }); // cascades to tutor rows and daily activity
    }
    await db.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  it('401 without a session, and Gemini is not called', async () => {
    for (const path of ['/api/v1/translate', '/api/v1/ai-assistant/chat']) {
      const res = await call('POST', path, { json: { text: 'hi', to: 'ko', message: 'hi', userId: 1 } });
      assert.equal(res.status, 401, path);
    }
    assert.equal(geminiCalls, 0);
  });

  describe('with a database', { skip: !hasDb }, () => {
    for (const [label, send] of [['translate', translate], ['assistant chat', chat]]) {
      describe(label, () => {
        it('under the limit: works as before and counts one call', async () => {
          await setCount('a', 5);
          const res = await send('a');
          assert.equal(res.status, 200);
          assert.ok(res.body.translatedText || res.body.reply);
          assert.equal(await todayCount('a'), 6);
        });

        it('at the limit (19 used): the 20th call works, the 21st is 429', async () => {
          await setCount('b', LIMIT - 1);
          assert.equal((await send('b')).status, 200);
          assert.equal(await todayCount('b'), LIMIT);
          geminiCalls = 0;
          assertLimited(await send('b'));
          assert.equal(geminiCalls, 0, 'Gemini not called when over the limit');
          assert.equal(await todayCount('b'), LIMIT, 'a refused call is not counted');
        });

        it('a failed Gemini call is not counted', async () => {
          await setCount('c', 3);
          geminiFails = true;
          const res = await send('c');
          assert.ok(res.status >= 500, `status ${res.status}`);
          assert.equal(await todayCount('c'), 3);
        });
      });
    }

    it('assistant voice message is limited and counted too', async () => {
      await setCount('d', LIMIT - 1);
      assert.equal((await chatAudio('d')).status, 200);
      assert.equal(await todayCount('d'), LIMIT);
      geminiCalls = 0;
      assertLimited(await chatAudio('d'));
      assert.equal(geminiCalls, 0);
    });

    it('counts one call per assistant message, however many Gemini calls it makes', async () => {
      await setCount('d', 0);
      assert.equal((await chat('d')).status, 200);
      assert.ok(geminiCalls >= 2, 'classify + reply');
      assert.equal(await todayCount('d'), 1);
    });

    it('identity comes from the session: another userId in the body is 403 and nothing is counted', async () => {
      await setCount('e', 0);
      const res = await call('POST', '/api/v1/ai-assistant/chat', { as: 'e', json: { message: 'hi', userId: users.a.account.id } });
      assert.equal(res.status, 403);
      assert.equal(await todayCount('e'), 0);
      assert.equal(geminiCalls, 0);
    });

    it('shares one bucket with tutor session start: tutor + assistant + translate add up to 20', async () => {
      await setCount('f', 0);
      assert.equal((await startTutor('f')).status, 201); // 1
      for (let i = 0; i < 9; i += 1) assert.equal((await chat('f')).status, 200); // 10
      for (let i = 0; i < 9; i += 1) assert.equal((await translate('f')).status, 200); // 19
      assert.equal((await startTutor('f')).status, 201); // 20
      assert.equal(await todayCount('f'), LIMIT);
      assertLimited(await chat('f'));
      assertLimited(await translate('f'));
      const tutor = await startTutor('f');
      assert.equal(tutor.status, 429);
      assert.equal(tutor.body.code, 'RATE_LIMITED');
    });

    it('the parse endpoint does not call Gemini and is not limited', async () => {
      await setCount('a', LIMIT);
      const res = await call('POST', '/api/v1/ai-assistant/parse/999999', { as: 'a', json: { userId: users.a.account.id } });
      assert.notEqual(res.status, 429);
    });
  });
});
