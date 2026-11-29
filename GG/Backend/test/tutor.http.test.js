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
const { FIXED_TIPS, MAX_SPEECH_DURATION_MS } = await import('../src/Service/tutorService.js');

const TIME_ZONE = 'Asia/Seoul';
const FORBIDDEN_KEYS = ['systemPrompt', 'contextSummary', 'tokenCount', 'userId', 'You are Nuri'];

describe('AI Tutor API', () => {
  const store = new session.MemoryStore();
  let server;
  let baseUrl;
  const users = {}; // name → { account, cookie }
  let gatewayCalls = [];
  let gatewayImpl;
  let summaryCalls = [];
  let summaryImpl;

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

  const defaultSummary = () => ({
    commonMistakes: [{ type: 'grammar', pattern: 'Counters', example: { original: '하나 잔', suggestion: '한 잔' }, note: 'Use 한 before counters.' }],
    tips: ['Practice counters.', 'Ask a question next time.'],
    tokenCount: 80,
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
    mock.method(llmGateway, 'generateSessionSummary', async (input) => {
      summaryCalls.push(structuredClone(input));
      return (summaryImpl ?? defaultSummary)(input);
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
    summaryCalls = [];
    summaryImpl = undefined;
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
      ['POST', '/sessions/1/end'], ['GET', '/vocabulary'],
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
        { content: 'hi', inputMode: 'voice', speechDurationMs: MAX_SPEECH_DURATION_MS + 1 },
        { content: 'hi', inputMode: 'voice', speechDurationMs: 4200.5 },
        { content: 'hi', inputMode: 'voice', speechDurationMs: '4200' },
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

    it('a voice message adds its speaking time to speakingSeconds; text and failed turns add none (task 033, D6KELE-20 AC5)', async () => {
      await makeUser('speaker', { native_language: 'Korean', target_language: 'English', target_language_proficiency: 'Beginner' });
      const userId = users.speaker.account.id;
      const { session } = (await api('POST', '/sessions', { as: 'speaker', body: {} })).body;
      const send = (body) => api('POST', `/sessions/${session.id}/messages`, { as: 'speaker', body });
      const speaking = async () => (await todayRow(userId))?.speakingSeconds ?? 0;

      assert.equal((await send({ content: 'I would like a latte', inputMode: 'voice', speechDurationMs: 4200 })).status, 200);
      assert.equal(await speaking(), 4, '4200 ms → +4');

      assert.equal((await send({ content: 'Make it iced, please', inputMode: 'text' })).status, 200);
      assert.equal(await speaking(), 4, 'text → +0');

      assert.equal((await send({ content: 'Yes', inputMode: 'voice', speechDurationMs: 400 })).status, 200);
      assert.equal((await send({ content: 'Thanks', inputMode: 'voice' })).status, 200);
      assert.equal(await speaking(), 4, 'under half a second, or no duration → +0');

      gatewayImpl = () => { throw new LlmError('AI_UNAVAILABLE', 'The AI tutor is not available right now.'); };
      assert.equal((await send({ content: 'One more', inputMode: 'voice', speechDurationMs: 9000 })).status, 503);
      assert.equal(await speaking(), 4, 'a failed turn records nothing');

      gatewayImpl = undefined;
      assert.equal((await send({ content: 'Medium size', inputMode: 'voice', speechDurationMs: MAX_SPEECH_DURATION_MS })).status, 200);
      assert.equal(await speaking(), 4 + MAX_SPEECH_DURATION_MS / 1000, 'the longest allowed message');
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

    // -----------------------------------------------------------------------------------------
    // Task 031 (D6KELE-32): vocabulary, end of session, recap and bonus XP.

    describe('vocabulary and end of session (task 031)', () => {
      const GRAMMAR = { type: 'grammar', original: '하나 잔', suggestion: '한 잔', note: 'Counters.' };
      let counter = 0;

      /** A fresh user, so each case starts with an empty vocabulary and today's counters at zero. */
      const freshUser = async (profile = {}) => {
        counter += 1;
        const name = `t31-${counter}`;
        await makeUser(name, { native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Beginner', ...profile });
        return { name, id: users[name].account.id };
      };

      const start = async (name, body = {}) => (await api('POST', '/sessions', { as: name, body })).body.session;

      /** One learner message (`content`); `turn` overrides fields of the stubbed gateway's answer. */
      const say = async (name, sessionId, turn = {}, content = '안녕하세요') => {
        gatewayImpl = (input) => ({ ...defaultTurn(input), ...turn });
        const res = await api('POST', `/sessions/${sessionId}/messages`, { as: name, body: { content, inputMode: 'text' } });
        assert.equal(res.status, 200, res.text);
        return res;
      };

      const sayTimes = async (name, sessionId, times, turn) => {
        for (let i = 0; i < times; i += 1) await say(name, sessionId, turn);
      };

      const end = (name, sessionId) => api('POST', `/sessions/${sessionId}/end`, { as: name });
      const wordsOf = (userId) => db.TutorVocabulary.findAll({ where: { userId }, order: [['id', 'ASC']], raw: true });
      const accountOf = (userId) => db.UserAccount.findByPk(userId, { raw: true });

      describe('vocabulary on each turn', () => {
        it('the same term seen twice is one row with timesSeen = 2 and its first session (AC1)', async () => {
          const { name, id } = await freshUser();
          const first = await start(name);
          const second = await start(name);
          await say(name, first.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          await say(name, second.id, { newVocabulary: [{ term: '잔', translation: 'a different meaning' }] });

          const rows = await wordsOf(id);
          assert.equal(rows.length, 1);
          assert.equal(rows[0].timesSeen, 2);
          assert.equal(rows[0].sessionId, first.id, 'the session where it was first seen');
          assert.equal(rows[0].translation, 'cup', 'the first translation stays');
          assert.equal(rows[0].language, 'Korean');
          assert.equal(Boolean(rows[0].mastered), false);
        });

        it('a term in usedVocabulary on a later turn becomes mastered (AC1)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          await say(name, session.id, { usedVocabulary: ['잔'] }, '한 잔 주세요');
          assert.equal(Boolean((await wordsOf(id))[0].mastered), true);

          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          const [row] = await wordsOf(id);
          assert.equal(Boolean(row.mastered), true, 'seeing it again keeps it mastered');
          assert.equal(row.timesSeen, 2);
        });

        it('a word first introduced in this turn is not mastered by this turn', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }], usedVocabulary: ['잔'] }, '한 잔 주세요');
          assert.equal(Boolean((await wordsOf(id))[0].mastered), false);
        });

        it('usedVocabulary never creates a row or touches other users or languages', async () => {
          const { name, id } = await freshUser();
          const rival = await freshUser();
          const session = await start(name);
          const rivalSession = await start(rival.name);
          await say(rival.name, rivalSession.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          await db.TutorVocabulary.create({ userId: id, term: '커피', translation: 'coffee', language: 'English' });

          await say(name, session.id, { usedVocabulary: ['잔', '커피'] }, '커피 한 잔');

          assert.equal(Boolean((await wordsOf(rival.id))[0].mastered), false, "another user's word");
          const rows = await wordsOf(id);
          assert.equal(rows.length, 1, 'the unknown term made no row');
          assert.equal(Boolean(rows[0].mastered), false, 'a word in another language');
        });

        it('a word the model reports but the learner never wrote is not mastered (review R7b)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }, { term: '영수증', translation: 'receipt' }] });
          await say(name, session.id, { usedVocabulary: ['잔', '영수증'] }, '한 잔 주세요');
          const mastered = (await wordsOf(id)).filter((r) => r.mastered).map((r) => r.term);
          assert.deepEqual(mastered, ['잔']);
        });

        it('a Korean verb is mastered by a conjugated form (review R7b)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '먹다', translation: 'to eat' }, { term: '공부하다', translation: 'to study' }] });
          await say(name, session.id, { usedVocabulary: ['먹다', '공부하다'] }, '밥을 먹고 한국어를 공부해요');
          assert.ok((await wordsOf(id)).every((r) => r.mastered));
        });

        it('mastery follows the user across sessions, as the ticket says', async () => {
          const { name, id } = await freshUser();
          const first = await start(name);
          const second = await start(name);
          await say(name, first.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          await say(name, second.id, { usedVocabulary: ['잔'] }, '한 잔 주세요');
          assert.equal(Boolean((await wordsOf(id))[0].mastered), true);
        });

        it('stores terms differing only by case on one row (MySQL collation)', async () => {
          const { name, id } = await freshUser({ target_language: 'English', native_language: 'Korean' });
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: 'Oat Milk', translation: '귀리 우유' }] });
          await say(name, session.id, { newVocabulary: [{ term: 'oat milk', translation: '귀리 우유' }] });
          await say(name, session.id, { usedVocabulary: ['OAT MILK'] }, 'With oat milk, please');
          const rows = await wordsOf(id);
          assert.equal(rows.length, 1);
          assert.equal(rows[0].term, 'Oat Milk');
          assert.equal(rows[0].timesSeen, 2);
          assert.equal(Boolean(rows[0].mastered), true);
        });

        it('keeps different Korean words apart and stores the same word once whatever its Unicode form', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '사이즈', translation: 'size' }, { term: '영수증', translation: 'receipt' }, { term: '포장', translation: 'takeout' }] });
          await say(name, session.id, { newVocabulary: [{ term: '사이즈'.normalize('NFD'), translation: 'size' }] });
          const rows = await wordsOf(id);
          assert.equal(rows.length, 3);
          assert.equal(rows.find((r) => r.term === '사이즈').timesSeen, 2);
        });

        it('an unusable word is skipped and the learner keeps their turn (D3)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          const longest = '단'.repeat(100);
          const res = await say(name, session.id, {
            newVocabulary: [{ term: 'x'.repeat(101), translation: 'too long' }, { term: ' ', translation: 'blank' }, { term: longest, translation: 'fits' }],
          });
          assert.deepEqual(res.body.newVocabulary, [{ term: longest, translation: 'fits' }]);
          assert.equal((await db.TutorSession.findByPk(session.id)).messageCount, 1);
          assert.deepEqual((await wordsOf(id)).map((r) => r.term), [longest]);
        });

        it('simultaneous turns count every sighting and don\'t deadlock, whatever order the model lists words in', async () => {
          const { name, id } = await freshUser();
          const sessions = [await start(name), await start(name), await start(name), await start(name)];
          const words = ['가방', '나무', '다리'].map((term) => ({ term, translation: 'word' }));
          gatewayImpl = (input) => ({
            ...defaultTurn(input),
            newVocabulary: input.userText === 'reverse' ? [...words].reverse() : words,
          });
          const results = await Promise.all(sessions.map((s, i) =>
            api('POST', `/sessions/${s.id}/messages`, { as: name, body: { content: i % 2 ? 'reverse' : 'forward', inputMode: 'text' } })));
          assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200], results.map((r) => r.text).join('\n'));
          const rows = await wordsOf(id);
          assert.equal(rows.length, 3);
          assert.ok(rows.every((r) => r.timesSeen === 4), JSON.stringify(rows.map((r) => r.timesSeen)));
        });

        it('simultaneous first turns of the day, with a session start and an end, don\'t deadlock (review R1)', async () => {
          const { name, id } = await freshUser();
          const sessions = [await start(name), await start(name), await start(name), await start(name)];
          const ending = await start(name);
          await sayTimes(name, ending.id, 5);
          await db.UserDailyActivity.destroy({ where: { userId: id } }); // the sessions began yesterday
          gatewayImpl = (input) => ({ ...defaultTurn(input), newVocabulary: [{ term: '가방', translation: 'bag' }] });
          const results = await Promise.all([
            ...sessions.map((s) => api('POST', `/sessions/${s.id}/messages`, { as: name, body: { content: '안녕', inputMode: 'text' } })),
            api('POST', '/sessions', { as: name, body: {} }),
            end(name, ending.id),
          ]);
          assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200, 201, 200], results.map((r) => r.text).join('\n'));
          const today = await todayRow(id);
          assert.equal(today.tutorMessages, 4);
          assert.equal(today.tutorXpEarned, 4 * 2 + 10, 'four turns and one session bonus');
        });

        it('does not store the opening line\'s vocabulary (D5)', async () => {
          const { name, id } = await freshUser();
          gatewayImpl = (input) => ({ ...defaultTurn(input), newVocabulary: [{ term: '어서 오세요', translation: 'welcome' }] });
          await start(name);
          assert.equal((await wordsOf(id)).length, 0);
        });

        it('a failed AI call stores no vocabulary', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          gatewayImpl = () => { throw new LlmError('AI_UNAVAILABLE', 'The AI tutor is not available right now.'); };
          const res = await api('POST', `/sessions/${session.id}/messages`, { as: name, body: { content: '안녕', inputMode: 'text' } });
          assert.equal(res.status, 503);
          assert.equal((await wordsOf(id)).length, 0);
        });
      });

      describe('GET /vocabulary', () => {
        it('returns only the caller\'s rows, in the api.md shape, most recently seen first (AC5)', async () => {
          const { name, id } = await freshUser();
          const rival = await freshUser();
          const earlier = new Date('2026-01-01T00:00:00Z');
          await db.TutorVocabulary.create({ userId: id, term: '잔', translation: 'cup', language: 'Korean', mastered: true, timesSeen: 3, lastSeenAt: earlier });
          await db.TutorVocabulary.create({ userId: id, term: '포장', translation: 'takeout', language: 'Korean' });
          await db.TutorVocabulary.create({ userId: rival.id, term: '비밀', translation: 'secret', language: 'Korean' });

          const res = await api('GET', '/vocabulary', { as: name });
          assert.equal(res.status, 200);
          assert.deepEqual(res.body.map((w) => w.term), ['포장', '잔']);
          assert.deepEqual(res.body[1], { term: '잔', translation: 'cup', language: 'Korean', timesSeen: 3, mastered: true, lastSeenAt: earlier.toISOString() });
          assertNoInternals(res.text);
          assert.ok(!res.text.includes('sessionId'));
          assert.ok(!res.text.includes('비밀'));
        });

        it('filters by mastered, and ignores any other value (AC5)', async () => {
          const { name, id } = await freshUser();
          await db.TutorVocabulary.create({ userId: id, term: '잔', translation: 'cup', language: 'Korean', mastered: true });
          await db.TutorVocabulary.create({ userId: id, term: '포장', translation: 'takeout', language: 'Korean' });
          const terms = async (query) => (await api('GET', `/vocabulary${query}`, { as: name })).body.map((w) => w.term).sort();
          assert.deepEqual(await terms('?mastered=true'), ['잔']);
          assert.deepEqual(await terms('?mastered=false'), ['포장']);
          assert.deepEqual(await terms('?mastered=maybe'), ['잔', '포장'].sort());
          assert.deepEqual(await terms(''), ['잔', '포장'].sort());
        });

        it('is an empty list for a new learner and survives deleting the session', async () => {
          const { name } = await freshUser();
          assert.deepEqual((await api('GET', '/vocabulary', { as: name })).body, []);
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          assert.equal((await api('DELETE', `/sessions/${session.id}`, { as: name })).status, 204);
          assert.deepEqual((await api('GET', '/vocabulary', { as: name })).body.map((w) => w.term), ['잔']);
        });
      });

      describe('POST /sessions/:id/end', () => {
        it('returns the section 5 recap with one gateway call (AC2)', async () => {
          const { name, id } = await freshUser();
          const cafe = await db.TutorScenario.findOne({ where: { slug: 'cafe-order-ko' } });
          const session = await start(name, { scenarioId: cafe.id });
          await say(name, session.id, { feedback: [GRAMMAR, { ...GRAMMAR, type: 'spelling' }], newVocabulary: [{ term: '잔', translation: 'cup' }] });
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }, { term: '포장', translation: 'takeout' }] });
          const before = await todayRow(id);

          const res = await end(name, session.id);
          assert.equal(res.status, 200, res.text);
          assertNoInternals(res.text);

          assert.equal(summaryCalls.length, 1);
          assert.deepEqual(summaryCalls[0], {
            targetLanguage: 'Korean',
            level: 'Beginner',
            nativeLanguage: 'English',
            feedbackItems: [GRAMMAR, { ...GRAMMAR, type: 'spelling' }],
          });
          assert.ok(!JSON.stringify(summaryCalls[0]).includes(users[name].account.email), 'no email sent to the AI');

          const { session: ended } = res.body;
          assert.equal(ended.status, 'completed');
          assert.ok(ended.endedAt);
          assert.equal(ended.messageCount, 2);
          assert.equal(ended.xpEarned, 4);
          assert.deepEqual(ended.summary.scenario, { slug: 'cafe-order-ko', titleEn: 'Ordering at a café', titleKo: '카페에서 주문하기' });
          assert.equal(ended.summary.version, 1);
          assert.equal(ended.summary.targetLanguage, 'Korean');
          assert.equal(ended.summary.proficiencyLevel, 'Beginner');
          assert.deepEqual(ended.summary.stats, { learnerMessages: 2, durationMinutes: 0, xpEarned: 4, bonusXp: 0, corrections: { grammar: 1, vocabulary: 0, spelling: 1 } });
          assert.deepEqual(
            [...ended.summary.newVocabulary].sort((a, b) => a.term.localeCompare(b.term)),
            [{ term: '잔', translation: 'cup', timesSeen: 2 }, { term: '포장', translation: 'takeout', timesSeen: 1 }].sort((a, b) => a.term.localeCompare(b.term)),
          );
          assert.deepEqual(ended.summary.commonMistakes, defaultSummary().commonMistakes);
          assert.deepEqual(ended.summary.tips, defaultSummary().tips);

          assert.equal((await todayRow(id)).aiOtherCalls - before.aiOtherCalls, 1);

          // Reopening from history shows the same recap (D6KELE-63 AC2).
          const reopened = await api('GET', `/sessions/${session.id}`, { as: name });
          assert.deepEqual(reopened.body.session.summary, ended.summary);
          assert.equal(reopened.body.messages.length, 5, 'saveHistory on: messages stay');
        });

        /** Moves the user's words back an hour, so they were last seen before a session started now. */
        const ageWords = (userId) =>
          db.TutorVocabulary.update({ lastSeenAt: new Date(Date.now() - 3600000) }, { where: { userId } });

        it('the recap lists the words seen in this session, repeats included, and not older ones (review R6)', async () => {
          const { name, id } = await freshUser();
          const earlier = await start(name);
          await say(name, earlier.id, { newVocabulary: [{ term: '옛날', translation: 'old word' }, { term: '안녕', translation: 'hi' }] });
          await ageWords(id);
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '새말', translation: 'new word' }] });
          await say(name, session.id, { newVocabulary: [{ term: '옛날', translation: 'old word' }] }); // seen again, most recently
          const { summary } = (await end(name, session.id)).body.session;
          const byTerm = (a, b) => a.term.localeCompare(b.term);
          assert.deepEqual([...summary.newVocabulary].sort(byTerm), [{ term: '새말', translation: 'new word', timesSeen: 1 }, { term: '옛날', translation: 'old word', timesSeen: 2 }].sort(byTerm));
        });

        it('a session that only repeats known words still lists them (review R6)', async () => {
          const { name, id } = await freshUser();
          const earlier = await start(name);
          await say(name, earlier.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          assert.equal((await api('DELETE', `/sessions/${earlier.id}`, { as: name })).status, 204);
          await ageWords(id);
          const session = await start(name);
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          const { summary } = (await end(name, session.id)).body.session;
          assert.deepEqual(summary.newVocabulary, [{ term: '잔', translation: 'cup', timesSeen: 2 }], 'even though its first session was deleted');
        });

        it('the recap leaves out words in the other language', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await db.TutorVocabulary.create({ userId: id, term: 'cup', translation: '잔', language: 'English' });
          await say(name, session.id, { newVocabulary: [{ term: '잔', translation: 'cup' }] });
          const { summary } = (await end(name, session.id)).body.session;
          assert.deepEqual(summary.newVocabulary.map((w) => w.term), ['잔']);
        });

        it('the recap lists at most 10 words', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          for (let batch = 0; batch < 4; batch += 1) {
            await say(name, session.id, { newVocabulary: [0, 1, 2].map((i) => ({ term: `단어${batch}-${i}`, translation: 'word' })) });
          }
          const { summary } = (await end(name, session.id)).body.session;
          assert.equal(summary.newVocabulary.length, 10);
        });

        it('an empty session makes no call and is abandoned (AC2, G7)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          const before = await todayRow(id);
          const res = await end(name, session.id);
          assert.equal(res.status, 200);
          assert.equal(summaryCalls.length, 0);
          assert.equal(res.body.session.status, 'abandoned');
          assert.equal(res.body.session.summary, null);
          assert.ok(res.body.session.endedAt);
          assert.equal(res.body.session.xpEarned, 0);
          assert.equal((await todayRow(id)).aiOtherCalls, before.aiOtherCalls);
          assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 1, 'saveHistory on: the opening line stays');
        });

        it('no feedback → no call, completed, the fixed tip in each language (AC2)', async () => {
          const english = await freshUser();
          const englishSession = await start(english.name);
          await say(english.name, englishSession.id);
          const before = await todayRow(english.id);
          const res = await end(english.name, englishSession.id);
          assert.equal(summaryCalls.length, 0);
          assert.equal(res.body.session.status, 'completed');
          assert.deepEqual(res.body.session.summary.commonMistakes, []);
          assert.deepEqual(res.body.session.summary.tips, [FIXED_TIPS.English]);
          assert.equal((await todayRow(english.id)).aiOtherCalls, before.aiOtherCalls, 'no AI call, nothing counted');

          const korean = await freshUser({ native_language: 'Korean', target_language: 'English' });
          const koreanSession = await start(korean.name);
          await say(korean.name, koreanSession.id);
          const koreanRes = await end(korean.name, koreanSession.id);
          assert.deepEqual(koreanRes.body.session.summary.tips, [FIXED_TIPS.Korean]);
        });

        it('falls back to the fixed tip when the model returns no tips', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          summaryImpl = () => ({ ...defaultSummary(), tips: [] });
          const { summary } = (await end(name, session.id)).body.session;
          assert.deepEqual(summary.tips, [FIXED_TIPS.English]);
          assert.equal(summary.commonMistakes.length, 1);
        });

        it('a second /end → 409 with no second call or bonus (AC2)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5, { feedback: [GRAMMAR] });
          assert.equal((await end(name, session.id)).status, 200);
          const after = await accountOf(id);
          summaryCalls = [];

          const again = await end(name, session.id);
          assert.equal(again.status, 409);
          assert.equal(again.body.code, 'SESSION_NOT_ACTIVE');
          assert.equal(summaryCalls.length, 0);
          assert.equal((await accountOf(id)).xp, after.xp);

          const empty = await start(name);
          assert.equal((await end(name, empty.id)).status, 200);
          assert.equal((await end(name, empty.id)).status, 409, 'an abandoned session has ended too');
        });

        it('bonus: 5 messages → +10 everywhere it is counted (AC3)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5);
          const account = await accountOf(id);
          const today = await todayRow(id);

          const { session: ended } = (await end(name, session.id)).body;
          assert.equal(ended.xpEarned, 20);
          assert.equal(ended.summary.stats.xpEarned, 20, 'the recap includes the bonus');
          assert.equal(ended.summary.stats.bonusXp, 10, 'and says how much of it was the bonus (task 072)');
          assert.equal((await accountOf(id)).xp, account.xp + 10);
          const after = await todayRow(id);
          assert.equal(after.tutorXpEarned, today.tutorXpEarned + 10);
          assert.equal(after.xpEarned, today.xpEarned + 10);
          assert.equal(after.tutorSessions, today.tutorSessions, 'the session was counted at its first message');
          assert.equal(after.tutorMessages, today.tutorMessages);
        });

        it('bonus: 4 messages → none (AC3)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 4);
          const account = await accountOf(id);
          const { session: ended } = (await end(name, session.id)).body;
          assert.equal(ended.status, 'completed');
          assert.equal(ended.xpEarned, 8);
          assert.equal(ended.summary.stats.bonusXp, 0, 'no bonus to split out (task 072)');
          assert.equal((await accountOf(id)).xp, account.xp);
        });

        it('bonus: trimmed by the daily cap, and zero once it is reached (AC3)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5);
          await setToday(id, { tutorXpEarned: 97 });
          const account = await accountOf(id);
          const { session: ended } = (await end(name, session.id)).body;
          assert.equal(ended.xpEarned, 13);
          assert.equal(ended.summary.stats.bonusXp, 3, 'the trimmed bonus (task 072)');
          assert.equal((await accountOf(id)).xp, account.xp + 3);
          assert.equal((await todayRow(id)).tutorXpEarned, 100);

          const capped = await start(name);
          await sayTimes(name, capped.id, 5);
          const accountAtCap = await accountOf(id);
          const cappedEnd = (await end(name, capped.id)).body.session;
          assert.equal(cappedEnd.xpEarned, 0);
          assert.equal((await accountOf(id)).xp, accountAtCap.xp);
          assert.equal((await todayRow(id)).tutorXpEarned, 100);
        });

        it('the bonus levels the account up', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5);
          await db.UserAccount.update({ xp: 495, level: 1 }, { where: { id } });
          const body = (await end(name, session.id)).body;
          const account = await accountOf(id);
          assert.deepEqual([account.level, account.xp], [2, 5]);
          assert.deepEqual([body.levelBefore, body.levelAfter], [1, 2], 'reported for the banner (task 072)');
        });

        it('levels: a level crossed by message XP counts, not just the bonus (task 072)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await db.UserAccount.update({ xp: 496, level: 1 }, { where: { id } });
          await sayTimes(name, session.id, 2); // 496 + 4 → level 2, 0 XP
          assert.deepEqual([(await accountOf(id)).level, (await accountOf(id)).xp], [2, 0]);
          const body = (await end(name, session.id)).body;
          assert.equal(body.session.xpEarned, 4, 'no bonus under 5 messages');
          assert.deepEqual([body.levelBefore, body.levelAfter], [1, 2]);
        });

        it('levels: unchanged when no level is crossed (task 072)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await db.UserAccount.update({ xp: 100, level: 3 }, { where: { id } });
          await sayTimes(name, session.id, 5);
          const body = (await end(name, session.id)).body;
          assert.deepEqual([body.levelBefore, body.levelAfter], [3, 3]);
        });

        it('levels: not returned for an abandoned session (task 072)', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          const body = (await end(name, session.id)).body;
          assert.equal(body.session.status, 'abandoned');
          assert.equal(body.levelBefore, undefined);
          assert.equal(body.levelAfter, undefined);
        });

        it('saveHistory=false: no messages remain, counts and recap stay (AC4)', async () => {
          const { name } = await freshUser();
          const session = await start(name, { saveHistory: false });
          await sayTimes(name, session.id, 5, { feedback: [GRAMMAR], newVocabulary: [{ term: '잔', translation: 'cup' }] });

          const res = await end(name, session.id);
          assert.equal(res.status, 200);
          assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
          const { session: ended } = res.body;
          assert.equal(ended.messageCount, 5);
          assert.equal(ended.xpEarned, 20);
          assert.deepEqual(ended.summary.stats.corrections, { grammar: 5, vocabulary: 0, spelling: 0 }, 'counted before deleting');
          assert.equal(ended.summary.commonMistakes.length, 1);
          assert.equal(summaryCalls[0].feedbackItems.length, 5);
          assert.deepEqual(ended.summary.newVocabulary, [{ term: '잔', translation: 'cup', timesSeen: 5 }]);

          const reopened = (await api('GET', `/sessions/${session.id}`, { as: name })).body;
          assert.deepEqual(reopened.messages, []);
          assert.deepEqual(reopened.session.summary, ended.summary);
        });

        it('saveHistory=false: an empty session loses its opening line too (AC4, D4)', async () => {
          const { name } = await freshUser();
          const session = await start(name, { saveHistory: false });
          const res = await end(name, session.id);
          assert.equal(res.body.session.status, 'abandoned');
          assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
        });

        it('uses saveHistory as PATCHed before the end', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          await say(name, session.id);
          await api('PATCH', `/sessions/${session.id}`, { as: name, body: { saveHistory: false } });
          await end(name, session.id);
          assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
        });

        it('403 for another user, 404 for an unknown id (AC5)', async () => {
          const { name } = await freshUser();
          const rival = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          const res = await end(rival.name, session.id);
          assert.equal(res.status, 403);
          assert.equal(res.body.code, 'FORBIDDEN');
          assert.equal(summaryCalls.length, 0);
          assert.equal((await db.TutorSession.findByPk(session.id)).status, 'active');
          assert.equal((await end(name, 99999999)).status, 404);
          assert.equal((await end(name, 'abc')).status, 404);
        });

        it('over the daily other-call limit: no AI call, and the session still ends with the fixed tip (AC6, D2 as changed in review R2)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5, { feedback: [GRAMMAR] });
          await setToday(id, { aiOtherCalls: 20 });
          const account = await accountOf(id);

          const res = await end(name, session.id);
          assert.equal(res.status, 200, res.text);
          assert.equal(summaryCalls.length, 0);
          const { session: ended } = res.body;
          assert.equal(ended.status, 'completed');
          assert.deepEqual(ended.summary.commonMistakes, []);
          assert.deepEqual(ended.summary.tips, [FIXED_TIPS.English]);
          assert.deepEqual(ended.summary.stats.corrections, { grammar: 5, vocabulary: 0, spelling: 0 });
          assert.equal(ended.xpEarned, 20, 'the bonus is still paid');
          assert.equal((await accountOf(id)).xp, account.xp + 10);
          assert.equal((await todayRow(id)).aiOtherCalls, 20);
        });

        it('the 20th other AI call of the day is allowed and counted', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          await setToday(id, { aiOtherCalls: 19 });
          const res = await end(name, session.id);
          assert.equal(summaryCalls.length, 1);
          assert.deepEqual(res.body.session.summary.tips, defaultSummary().tips);
          assert.equal((await todayRow(id)).aiOtherCalls, 20);
        });

        it('sessions that need no AI call still end at the limit (D2)', async () => {
          const { name, id } = await freshUser();
          const empty = await start(name);
          const noFeedback = await start(name);
          await say(name, noFeedback.id);
          await setToday(id, { aiOtherCalls: 20 });
          assert.equal((await end(name, empty.id)).body.session.status, 'abandoned');
          assert.equal((await end(name, noFeedback.id)).body.session.status, 'completed');
        });

        for (const [label, error] of [
          ['AI down', () => new LlmError('AI_UNAVAILABLE', 'The AI tutor is not available right now.')],
          ['AI busy', () => new LlmError('RATE_LIMITED', 'The AI tutor is busy right now.', { retryAfterSeconds: 42 })],
        ]) {
          it(`a gateway error (${label}) still ends the session with the fixed tip, and is not counted (review R2)`, async () => {
            const { name, id } = await freshUser();
            const session = await start(name, { saveHistory: false });
            await sayTimes(name, session.id, 5, { feedback: [GRAMMAR] });
            const account = await accountOf(id);
            const today = await todayRow(id);

            summaryImpl = () => { throw error(); };
            const res = await end(name, session.id);
            assert.equal(res.status, 200, res.text);
            assert.equal(summaryCalls.length, 1);
            const { session: ended } = res.body;
            assert.equal(ended.status, 'completed');
            assert.deepEqual(ended.summary.commonMistakes, []);
            assert.deepEqual(ended.summary.tips, [FIXED_TIPS.English]);
            assert.equal(ended.xpEarned, 20);
            assert.equal((await accountOf(id)).xp, account.xp + 10);
            assert.equal((await todayRow(id)).aiOtherCalls, today.aiOtherCalls, 'a failed call is not counted');
            assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
          });
        }

        it('a bug in the gateway (not an LlmError) is still a 500 and changes nothing', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          summaryImpl = () => { throw new TypeError('boom'); };
          const res = await end(name, session.id);
          assert.equal(res.status, 500);
          assert.equal((await db.TutorSession.findByPk(session.id)).status, 'active');
        });

        it('bad stored feedback items do not block the end (review R3)', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          await db.TutorMessage.update(
            { feedback: [null, 'grammar', { type: 'constructor' }, { type: 'toString' }, GRAMMAR] },
            { where: { sessionId: session.id, role: 'user' } },
          );
          const res = await end(name, session.id);
          assert.equal(res.status, 200, res.text);
          assert.deepEqual(res.body.session.summary.stats.corrections, { grammar: 1, vocabulary: 0, spelling: 0 });
          assert.equal(summaryCalls.length, 1);
          assert.equal(summaryCalls[0].feedbackItems.length, 3, 'only the objects reach the gateway');
        });

        it('ended by another request during the AI call → 409, one recap and one bonus (D7)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5, { feedback: [GRAMMAR] });
          const account = await accountOf(id);
          const today = await todayRow(id);

          let inner;
          summaryImpl = async () => {
            summaryImpl = () => ({ ...defaultSummary(), tips: ['from the first request'] });
            inner = await end(name, session.id); // the other request finishes while this one waits for the AI
            return defaultSummary();
          };
          const outer = await end(name, session.id);

          assert.equal(inner.status, 200);
          assert.equal(outer.status, 409);
          assert.equal(outer.body.code, 'SESSION_NOT_ACTIVE');
          assert.equal(summaryCalls.length, 2, 'a double submit can use one extra Gemini call');
          assert.equal((await accountOf(id)).xp, account.xp + 10);
          const after = await todayRow(id);
          assert.equal(after.tutorXpEarned - today.tutorXpEarned, 10);
          assert.equal(after.aiOtherCalls - today.aiOtherCalls, 2, "the losing request's call counts too (review R5)");
          assert.deepEqual((await api('GET', `/sessions/${session.id}`, { as: name })).body.session.summary.tips, ['from the first request']);
        });

        it('two real /end requests at once save one result', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await sayTimes(name, session.id, 5, { feedback: [GRAMMAR] });
          const account = await accountOf(id);
          const today = await todayRow(id);
          const results = await Promise.all([end(name, session.id), end(name, session.id)]);
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
          assert.equal((await accountOf(id)).xp, account.xp + 10);
          assert.equal((await todayRow(id)).aiOtherCalls - today.aiOtherCalls, summaryCalls.length, 'every call made is counted (review R5)');
        });

        it('a message with new feedback saved during the AI call is counted, and the stale AI half is dropped (review R4)', async () => {
          const { name, id } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          const today = await todayRow(id);
          summaryImpl = async () => {
            summaryImpl = undefined;
            await say(name, session.id, { feedback: [{ ...GRAMMAR, type: 'vocabulary' }] });
            return defaultSummary();
          };
          const { session: ended } = (await end(name, session.id)).body;
          assert.equal(ended.messageCount, 2);
          assert.equal(ended.summary.stats.learnerMessages, 2);
          assert.deepEqual(ended.summary.stats.corrections, { grammar: 1, vocabulary: 1, spelling: 0 });
          assert.deepEqual(ended.summary.commonMistakes, []);
          assert.deepEqual(ended.summary.tips, [FIXED_TIPS.English]);
          assert.equal((await todayRow(id)).aiOtherCalls - today.aiOtherCalls, 1, 'the call was made, so it counts');
        });

        it('a message without feedback saved during the AI call keeps the AI half (review R4)', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          await say(name, session.id, { feedback: [GRAMMAR] });
          summaryImpl = async () => {
            summaryImpl = undefined;
            await say(name, session.id);
            return defaultSummary();
          };
          const { session: ended } = (await end(name, session.id)).body;
          assert.equal(ended.summary.stats.learnerMessages, 2);
          assert.deepEqual(ended.summary.stats.corrections, { grammar: 1, vocabulary: 0, spelling: 0 });
          assert.deepEqual(ended.summary.tips, defaultSummary().tips);
        });

        it('a first message saved just before the end\'s transaction gives a completed recap, not abandoned', async () => {
          const { name } = await freshUser();
          const session = await start(name);
          const original = db.sequelize.transaction;
          // /end has read 0 messages and is about to open its transaction when the message lands.
          const hook = mock.method(db.sequelize, 'transaction', async function transaction(...args) {
            hook.mock.restore();
            await say(name, session.id, { feedback: [GRAMMAR] });
            return original.apply(db.sequelize, args);
          });
          const res = await end(name, session.id);
          assert.equal(res.status, 200, res.text);
          assert.equal(res.body.session.status, 'completed');
          assert.equal(res.body.session.summary.stats.learnerMessages, 1);
          assert.deepEqual(res.body.session.summary.stats.corrections, { grammar: 1, vocabulary: 0, spelling: 0 });
          assert.deepEqual(res.body.session.summary.commonMistakes, []);
          assert.deepEqual(res.body.session.summary.tips, [FIXED_TIPS.English]);
          assert.equal(summaryCalls.length, 0);
        });

        it('asks for the summary in the learner\'s native language; English when native = target', async () => {
          const korean = await freshUser({ native_language: 'Korean', target_language: 'English', target_language_proficiency: 'Intermediate' });
          const koreanSession = await start(korean.name);
          await say(korean.name, koreanSession.id, { feedback: [GRAMMAR] });
          await end(korean.name, koreanSession.id);
          assert.deepEqual(
            [summaryCalls[0].nativeLanguage, summaryCalls[0].targetLanguage, summaryCalls[0].level],
            ['Korean', 'English', 'Intermediate'],
          );

          const same = await freshUser({ native_language: 'Korean', target_language: 'Korean' });
          const sameSession = await start(same.name);
          await say(same.name, sameSession.id, { feedback: [GRAMMAR] });
          summaryCalls = [];
          await end(same.name, sameSession.id);
          assert.equal(summaryCalls[0].nativeLanguage, 'English');
        });
      });
    });
  });
});
