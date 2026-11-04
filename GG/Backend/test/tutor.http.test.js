// HTTP tests for the AI Tutor endpoints (task 026, step 6; D6KELE-12 AC1–AC3).
// The LLM Gateway is always stubbed: tests never call Gemini. 401 cases need no database;
// everything else runs only when DB_HOST is set.
import { describe, it, before, after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import session from 'express-session';

const SECRET = 'test-only-session-secret';
process.env.SESSION_SECRET = SECRET;

const hasDb = Boolean(process.env.DB_HOST);
const { createApp } = await import('../src/app.js');
const { SESSION_COOKIE_NAME } = await import('../src/config/session.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');
const { default: llmGateway, LlmError, MAX_HISTORY_TURNS } = await import('../src/Service/llmGateway.js');
const { localDateFor } = await import('../src/Service/localDate.js');

const TIME_ZONE = 'Asia/Seoul';
const FORBIDDEN_KEYS = ['systemPrompt', 'contextSummary', 'tokenCount', 'userId', 'You are Nuri'];

describe('AI Tutor API', () => {
  const store = new session.MemoryStore();
  let server;
  let baseUrl;
  const users = {}; // name → { account, cookie }
  let gatewayCalls = [];
  let gatewayImpl;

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

  /** Calls the API; returns { status, body, text, headers }. */
  const api = async (method, path, { as, body } = {}) => {
    const headers = {};
    if (as) headers.Cookie = users[as].cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}/api/tutor${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, text, headers: res.headers };
  };

  const assertNoInternals = (text) => {
    for (const key of FORBIDDEN_KEYS) assert.ok(!text.includes(key), `response contains "${key}"`);
  };

  const defaultTurn = (input) => ({
    reply: input.userText === null ? '어서 오세요! 주문하시겠어요?' : `reply to: ${input.userText}`,
    correctedText: null,
    feedback: [],
    newVocabulary: [],
    usedVocabulary: [],
    contextSummary: input.summarizeOlder ? `summary after: ${input.userText}` : null,
    tokenCount: 120,
    model: 'fake-model',
  });

  const todayRow = async (userId) =>
    db.UserDailyActivity.findOne({ where: { userId, activityDate: localDateFor(new Date(), TIME_ZONE) }, raw: true });

  const setToday = async (userId, counters) => {
    const activityDate = localDateFor(new Date(), TIME_ZONE);
    const [row] = await db.UserDailyActivity.findOrCreate({ where: { userId, activityDate }, defaults: { userId, activityDate } });
    await row.update(counters);
  };

  const makeUser = async (name, profile) => {
    const account = await db.UserAccount.create({
      email: `test+tutor-${name}-${crypto.randomUUID()}@example.com`,
      password: 'x',
      firstName: `Tutor${name}`,
      lastName: 'Test',
    });
    // profession is NOT NULL in the imported schema (same as the other DB tests).
    if (profile) await db.UserProfile.create({ id: account.id, profession: 'Student', default_time_zone: TIME_ZONE, ...profile });
    users[name] = { account, cookie: await seedSession(account.id) };
  };

  before(async () => {
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    mock.method(llmGateway, 'generateTutorTurn', async (input) => {
      gatewayCalls.push(structuredClone(input));
      return (gatewayImpl ?? defaultTurn)(input);
    });

    if (!hasDb) return;
    await makeUser('ko', { native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Beginner' });
    await makeUser('en', { native_language: 'Korean', target_language: 'English', target_language_proficiency: 'Intermediate' });
    await makeUser('noProfile', null);
    await makeUser('other', { native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Fluent' });
  });

  beforeEach(() => {
    gatewayCalls = [];
    gatewayImpl = undefined;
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

  it('401 on every route without a session (AC1)', async () => {
    for (const [method, path] of [
      ['GET', '/scenarios'], ['GET', '/sessions'], ['POST', '/sessions'], ['GET', '/sessions/1'],
      ['PATCH', '/sessions/1'], ['DELETE', '/sessions/1'], ['POST', '/sessions/1/messages'],
    ]) {
      const res = await api(method, path, { body: method === 'GET' || method === 'DELETE' ? undefined : {} });
      assert.equal(res.status, 401, `${method} ${path}`);
      assert.equal(res.body.code, 'UNAUTHENTICATED');
    }
    assert.equal(gatewayCalls.length, 0);
  });

  describe('with a database', { skip: !hasDb }, () => {
    it('lists the active scenarios for the caller\'s target language, without prompts (AC1)', async () => {
      const ko = await api('GET', '/scenarios', { as: 'ko' });
      assert.equal(ko.status, 200);
      assert.equal(ko.body.length, 7);
      assert.ok(ko.body.every((s) => s.targetLanguage === 'Korean' && s.slug.endsWith('-ko')));
      assert.deepEqual(Object.keys(ko.body[0]).sort(), ['descriptionEn', 'descriptionKo', 'difficulty', 'id', 'slug', 'targetLanguage', 'titleEn', 'titleKo']);
      assert.deepEqual(ko.body.map((s) => s.difficulty), ['Beginner', 'Beginner', 'Beginner', 'Beginner', 'Intermediate', 'Intermediate', 'Advanced']);
      assertNoInternals(ko.text);

      const en = await api('GET', '/scenarios', { as: 'en' });
      assert.ok(en.body.length === 7 && en.body.every((s) => s.slug.endsWith('-en')));

      const none = await api('GET', '/scenarios', { as: 'noProfile' });
      assert.deepEqual(none.body, []);
    });

    it('starts a free session with the tutor\'s opening line', async () => {
      const res = await api('POST', '/sessions', { as: 'ko', body: { scenarioId: null } });
      assert.equal(res.status, 201);
      const { session, openingMessage } = res.body;
      assert.equal(session.scenario, null);
      assert.equal(session.status, 'active');
      assert.equal(session.targetLanguage, 'Korean');
      assert.equal(session.proficiencyLevel, 'Beginner');
      assert.equal(session.messageCount, 0);
      assert.equal(session.saveHistory, true);
      assert.equal(openingMessage.role, 'assistant');
      assert.equal(openingMessage.content, '어서 오세요! 주문하시겠어요?');
      assertNoInternals(res.text);

      assert.equal(gatewayCalls.length, 1);
      const [call] = gatewayCalls;
      assert.equal(call.userText, null);
      assert.deepEqual(call.history, []);
      assert.match(call.systemPrompt, /THIS SESSION:\nROLE: You are Nuri, chatting as a friendly conversation partner/);
      assert.match(call.systemPrompt, /LEVEL: Beginner/);
      assert.ok(!JSON.stringify(call).includes(users.ko.account.firstName), 'no name sent to the AI');
      assert.ok(!JSON.stringify(call).includes(users.ko.account.email), 'no email sent to the AI');

      const row = await todayRow(users.ko.account.id);
      assert.equal(row.aiOtherCalls, 1);
      assert.equal(row.tutorSessions, 0, 'a session counts once it has a learner message');
    });

    it('starts a scenario session; another language\'s or an unknown scenario → 404', async () => {
      const cafe = await db.TutorScenario.findOne({ where: { slug: 'cafe-order-ko' } });
      const res = await api('POST', '/sessions', { as: 'ko', body: { scenarioId: cafe.id, voiceEnabled: true, saveHistory: false } });
      assert.equal(res.status, 201);
      assert.deepEqual(res.body.session.scenario, { id: cafe.id, slug: 'cafe-order-ko', titleEn: 'Ordering at a café', titleKo: '카페에서 주문하기' });
      assert.equal(res.body.session.voiceEnabled, true);
      assert.equal(res.body.session.saveHistory, false);
      assert.match(gatewayCalls[0].systemPrompt, /ROLE: You are a friendly barista at a small café in Seoul/);

      const cafeEn = await db.TutorScenario.findOne({ where: { slug: 'cafe-order-en' } });
      assert.equal((await api('POST', '/sessions', { as: 'ko', body: { scenarioId: cafeEn.id } })).status, 404);
      assert.equal((await api('POST', '/sessions', { as: 'ko', body: { scenarioId: 999999 } })).status, 404);

      await cafe.update({ isActive: false });
      try {
        assert.equal((await api('POST', '/sessions', { as: 'ko', body: { scenarioId: cafe.id } })).status, 404);
      } finally {
        await cafe.update({ isActive: true });
      }
      assert.equal(gatewayCalls.length, 1, 'no AI call for a rejected start');
    });

    it('400 when the profile has no target language or level', async () => {
      const res = await api('POST', '/sessions', { as: 'noProfile', body: { scenarioId: null } });
      assert.equal(res.status, 400);
      assert.equal(res.body.code, 'VALIDATION_ERROR');
      assert.equal(gatewayCalls.length, 0);
    });

    it('400 for invalid bodies, with details', async () => {
      assert.equal((await api('POST', '/sessions', { as: 'ko', body: { scenarioId: 'abc' } })).status, 400);
      const { session } = (await api('POST', '/sessions', { as: 'ko', body: {} })).body;
      const send = (body) => api('POST', `/sessions/${session.id}/messages`, { as: 'ko', body });
      for (const body of [
        { content: '', inputMode: 'text' },
        { content: '   ', inputMode: 'text' },
        { content: 'x'.repeat(1001), inputMode: 'text' },
        { content: 'hi' },
        { content: 'hi', inputMode: 'audio' },
        { content: 'hi', inputMode: 'text', speechDurationMs: 1200 },
        { content: 'hi', inputMode: 'voice', speechDurationMs: -1 },
      ]) {
        const res = await send(body);
        assert.equal(res.status, 400, JSON.stringify(body).slice(0, 80));
        assert.equal(res.body.code, 'VALIDATION_ERROR');
        assert.ok(Array.isArray(res.body.details) && res.body.details.length > 0);
      }
      assert.equal((await send({ content: 'x'.repeat(1000), inputMode: 'text' })).status, 200, '1000 characters is allowed');
      assert.equal((await api('PATCH', `/sessions/${session.id}`, { as: 'ko', body: {} })).status, 400);
      assert.equal((await api('PATCH', `/sessions/${session.id}`, { as: 'ko', body: { status: 'completed' } })).status, 400);
    });

    it('403 on another user\'s session; 404 for an unknown id (AC1)', async () => {
      const { session } = (await api('POST', '/sessions', { as: 'ko', body: {} })).body;
      gatewayCalls = [];
      for (const [method, path, body] of [
        ['GET', `/sessions/${session.id}`],
        ['POST', `/sessions/${session.id}/messages`, { content: '안녕', inputMode: 'text' }],
        ['PATCH', `/sessions/${session.id}`, { saveHistory: false }],
        ['DELETE', `/sessions/${session.id}`],
      ]) {
        const res = await api(method, path, { as: 'other', body });
        assert.equal(res.status, 403, `${method} ${path}`);
        assert.equal(res.body.code, 'FORBIDDEN');
      }
      assert.equal(gatewayCalls.length, 0);
      assert.equal((await api('GET', '/sessions/99999999', { as: 'ko' })).status, 404);
      assert.equal((await api('GET', '/sessions/abc', { as: 'ko' })).status, 404);
      assert.equal(await db.TutorSession.count({ where: { id: session.id } }), 1, 'still there');
    });

    it('a 13-turn conversation: history window, running summary, corrections, XP and counters (AC2)', async () => {
      const userId = users.ko.account.id;
      const before = await db.UserAccount.findByPk(userId, { raw: true });
      const beforeToday = (await todayRow(userId)) ?? { tutorMessages: 0, tutorSessions: 0, tutorXpEarned: 0, xpEarned: 0 };

      const { session } = (await api('POST', '/sessions', { as: 'ko', body: {} })).body;
      gatewayImpl = (input) => ({
        ...defaultTurn(input),
        ...(input.userText === '하나 잔 주세요'
          ? { correctedText: '한 잔 주세요', feedback: [{ type: 'grammar', original: '하나 잔', suggestion: '한 잔', note: 'Counters.' }], newVocabulary: [{ term: '잔', translation: 'cup' }] }
          : {}),
      });

      const replies = [];
      for (let turn = 1; turn <= 13; turn += 1) {
        const body = turn === 1
          ? { content: '하나 잔 주세요', inputMode: 'text' }
          : turn === 2 ? { content: '라테 주세요', inputMode: 'voice', speechDurationMs: 1800 } : { content: `메시지 ${turn}`, inputMode: 'text' };
        const res = await api('POST', `/sessions/${session.id}/messages`, { as: 'ko', body });
        assert.equal(res.status, 200, `turn ${turn}: ${res.text}`);
        assertNoInternals(res.text);
        assert.equal(res.body.xpEarned, 2);
        replies.push(res.body);
      }

      // Turn 1: corrections are stored and returned; vocabulary is passed through.
      assert.equal(replies[0].userMessage.correctedText, '한 잔 주세요');
      assert.deepEqual(replies[0].userMessage.feedback, [{ type: 'grammar', original: '하나 잔', suggestion: '한 잔', note: 'Counters.' }]);
      assert.deepEqual(replies[0].newVocabulary, [{ term: '잔', translation: 'cup' }]);
      assert.equal(replies[0].reply.role, 'assistant');
      assert.equal(replies[1].userMessage.inputMode, 'voice');

      // The gateway got the voice input mode and a growing history, capped at 12 turns.
      const messageCalls = gatewayCalls.slice(1); // [0] is the opening line
      assert.equal(messageCalls[1].inputMode, 'voice');
      assert.equal(messageCalls[0].history.length, 1); // the opening line
      assert.equal(messageCalls[5].history.length, 11);
      assert.equal(messageCalls[5].summarizeOlder, false);
      assert.equal(messageCalls[6].summarizeOlder, true, '7th message: 13 stored, the oldest is leaving the window');

      const turn13 = messageCalls[12];
      assert.equal(turn13.history.length, MAX_HISTORY_TURNS);
      assert.equal(turn13.summarizeOlder, true);
      assert.equal(turn13.contextSummary, 'summary after: 메시지 12', 'the summary saved on turn 12 is sent on turn 13');
      assert.equal(messageCalls[6].contextSummary, null, 'no summary before the window is full');
      assert.equal(messageCalls[7].contextSummary, 'summary after: 메시지 7');
      assert.equal(turn13.userText, '메시지 13');
      assert.deepEqual(turn13.history.at(-1), { role: 'assistant', content: 'reply to: 메시지 12' });
      assert.deepEqual(turn13.history[0], { role: 'user', content: '메시지 7' });
      assert.ok(turn13.history.every((m) => Object.keys(m).sort().join() === 'content,role'));

      // Stored state.
      const stored = await db.TutorSession.findByPk(session.id, { raw: true });
      assert.equal(stored.messageCount, 13);
      assert.equal(stored.xpEarned, 26);
      assert.equal(stored.contextSummary, 'summary after: 메시지 13');
      assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 27);
      const voice = await db.TutorMessage.findOne({ where: { sessionId: session.id, inputMode: 'voice' }, raw: true });
      assert.equal(voice.speechDurationMs, 1800);
      assert.equal((await db.TutorMessage.findOne({ where: { sessionId: session.id, role: 'assistant' }, order: [['id', 'DESC']], raw: true })).tokenCount, 120);

      const after = await db.UserAccount.findByPk(userId, { raw: true });
      assert.deepEqual([after.level, after.xp], [before.level, before.xp + 26]);

      const today = await todayRow(userId);
      assert.equal(today.tutorMessages - beforeToday.tutorMessages, 13);
      assert.equal(today.tutorSessions - beforeToday.tutorSessions, 1, 'one session with learner messages');
      assert.equal(today.tutorXpEarned - beforeToday.tutorXpEarned, 26);
      assert.equal(today.xpEarned - beforeToday.xpEarned, 26);

      // GET returns the session and every message in order, with no internals.
      const full = await api('GET', `/sessions/${session.id}`, { as: 'ko' });
      assert.equal(full.status, 200);
      assert.equal(full.body.messages.length, 27);
      assert.equal(full.body.messages[0].role, 'assistant');
      assert.equal(full.body.messages[1].correctedText, '한 잔 주세요');
      assertNoInternals(full.text);
    });

    it('caps tutor XP at 100 a day and levels the account up', async () => {
      const userId = users.other.account.id;
      await db.UserAccount.update({ xp: 499, level: 1 }, { where: { id: userId } });
      await setToday(userId, { tutorXpEarned: 99, tutorMessages: 0 });
      const { session } = (await api('POST', '/sessions', { as: 'other', body: {} })).body;

      const first = await api('POST', `/sessions/${session.id}/messages`, { as: 'other', body: { content: '안녕하세요', inputMode: 'text' } });
      assert.equal(first.body.xpEarned, 1, 'only 1 XP left under the cap');
      const account = await db.UserAccount.findByPk(userId, { raw: true });
      assert.deepEqual([account.level, account.xp], [2, 0]);

      const second = await api('POST', `/sessions/${session.id}/messages`, { as: 'other', body: { content: '반가워요', inputMode: 'text' } });
      assert.equal(second.status, 200);
      assert.equal(second.body.xpEarned, 0);
      assert.equal((await todayRow(userId)).tutorXpEarned, 100);
    });

    it('the 51st tutor message of the day → 429 RATE_LIMITED, scope "user", from the MySQL counter (AC3)', async () => {
      const userId = users.other.account.id;
      const { session } = (await api('POST', '/sessions', { as: 'other', body: {} })).body;
      await setToday(userId, { tutorMessages: 49 });

      const fiftieth = await api('POST', `/sessions/${session.id}/messages`, { as: 'other', body: { content: '50번째', inputMode: 'text' } });
      assert.equal(fiftieth.status, 200);

      gatewayCalls = [];
      const res = await api('POST', `/sessions/${session.id}/messages`, { as: 'other', body: { content: '51번째', inputMode: 'text' } });
      assert.equal(res.status, 429);
      assert.equal(res.body.code, 'RATE_LIMITED');
      assert.equal(res.body.scope, 'user');
      assert.ok(res.body.retryAfterSeconds > 0 && res.body.retryAfterSeconds <= 86400);
      assert.equal(res.headers.get('retry-after'), String(res.body.retryAfterSeconds));
      assert.equal(gatewayCalls.length, 0, 'no AI call over the limit');
      assert.equal((await todayRow(userId)).tutorMessages, 50);
    });

    it('the 21st other AI call of the day (session start) → 429', async () => {
      const userId = users.en.account.id;
      await setToday(userId, { aiOtherCalls: 20 });
      const res = await api('POST', '/sessions', { as: 'en', body: {} });
      assert.equal(res.status, 429);
      assert.equal(res.body.scope, 'user');
      assert.equal(gatewayCalls.length, 0);
      await setToday(userId, { aiOtherCalls: 0 });
    });

    it('passes the gateway\'s errors through and stores nothing', async () => {
      const userId = users.en.account.id;
      const { session } = (await api('POST', '/sessions', { as: 'en', body: {} })).body;
      const storedBefore = await db.TutorMessage.count({ where: { sessionId: session.id } });
      const todayBefore = await todayRow(userId);

      gatewayImpl = () => { throw new LlmError('RATE_LIMITED', 'The AI tutor is busy right now.', { retryAfterSeconds: 42 }); };
      const busy = await api('POST', `/sessions/${session.id}/messages`, { as: 'en', body: { content: 'Hello', inputMode: 'text' } });
      assert.equal(busy.status, 429);
      assert.deepEqual([busy.body.code, busy.body.scope, busy.body.retryAfterSeconds], ['RATE_LIMITED', 'service', 42]);

      gatewayImpl = () => { throw new LlmError('AI_UNAVAILABLE', 'The AI tutor is not available right now.'); };
      const down = await api('POST', `/sessions/${session.id}/messages`, { as: 'en', body: { content: 'Hello', inputMode: 'text' } });
      assert.equal(down.status, 503);
      assert.equal(down.body.code, 'AI_UNAVAILABLE');

      assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), storedBefore);
      assert.equal((await db.TutorSession.findByPk(session.id)).messageCount, 0);
      assert.equal((await todayRow(userId)).tutorMessages, todayBefore.tutorMessages);

      const sessionsBefore = await db.TutorSession.count({ where: { userId } });
      const failedStart = await api('POST', '/sessions', { as: 'en', body: {} });
      assert.equal(failedStart.status, 503);
      assert.equal(await db.TutorSession.count({ where: { userId } }), sessionsBefore, 'no session without an opening line');
    });

    it('409 when the session is no longer active', async () => {
      const { session } = (await api('POST', '/sessions', { as: 'en', body: {} })).body;
      await db.TutorSession.update({ status: 'completed', endedAt: new Date() }, { where: { id: session.id } });
      gatewayCalls = [];
      const res = await api('POST', `/sessions/${session.id}/messages`, { as: 'en', body: { content: 'Hello', inputMode: 'text' } });
      assert.equal(res.status, 409);
      assert.equal(res.body.code, 'SESSION_NOT_ACTIVE');
      assert.equal(gatewayCalls.length, 0);
    });

    it('PATCH updates the settings; DELETE removes the session and its messages', async () => {
      const { session } = (await api('POST', '/sessions', { as: 'en', body: {} })).body;
      const patched = await api('PATCH', `/sessions/${session.id}`, { as: 'en', body: { saveHistory: false, voiceEnabled: true } });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.session.saveHistory, false);
      assert.equal(patched.body.session.voiceEnabled, true);
      assertNoInternals(patched.text);

      const removed = await api('DELETE', `/sessions/${session.id}`, { as: 'en' });
      assert.equal(removed.status, 204);
      assert.equal((await api('GET', `/sessions/${session.id}`, { as: 'en' })).status, 404);
      assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
    });

    it('lists only the caller\'s sessions, newest first, with limit/before paging', async () => {
      const all = await api('GET', '/sessions', { as: 'ko' });
      assert.equal(all.status, 200);
      assert.ok(all.body.length >= 4);
      const ids = all.body.map((s) => s.id);
      assert.deepEqual(ids, [...ids].sort((a, b) => b - a));
      const ownIds = (await db.TutorSession.findAll({ where: { userId: users.ko.account.id }, attributes: ['id'], raw: true })).map((r) => r.id);
      assert.deepEqual([...ids].sort(), [...ownIds].sort());
      assertNoInternals(all.text);

      const page1 = await api('GET', '/sessions?limit=2', { as: 'ko' });
      const page2 = await api('GET', `/sessions?limit=2&before=${page1.body.at(-1).id}`, { as: 'ko' });
      assert.deepEqual(page1.body.map((s) => s.id), ids.slice(0, 2));
      assert.deepEqual(page2.body.map((s) => s.id), ids.slice(2, 4));
    });
  });
});
