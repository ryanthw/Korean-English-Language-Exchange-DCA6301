// HTTP tests for the Writing Journal endpoints (task 062, D6KELE-101). The LLM Gateway is always
// stubbed: tests never call Gemini. 401 cases need no database; everything else runs only when
// DB_HOST is set. Run DB tests with TZ=UTC (docs/development.md → "Writing tests").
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
const { default: llmGateway, LlmError } = await import('../src/Service/llmGateway.js');
const { localDateFor, addDays } = await import('../src/Service/localDate.js');
const { addXpToLevel, xpForLevel } = await import('../src/Service/gameConfig.js');
const journalService = await import('../src/Service/journalService.js');
const { DEFAULT_JOURNAL_DAILY_XP } = journalService;

const TIME_ZONE = 'Asia/Seoul';
const FORBIDDEN_KEYS = ['userId', 'checkedContent', 'tokenCount', '"model"', 'fake-model'];
const today = () => localDateFor(new Date(), TIME_ZONE);

describe('Writing Journal API', () => {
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
  const api = async (method, path, { as, body, prefix = '/api/journal' } = {}) => {
    const headers = {};
    if (as) headers.Cookie = users[as].cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${prefix}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, text, headers: res.headers };
  };

  const assertNoInternals = (text) => {
    for (const key of FORBIDDEN_KEYS) assert.ok(!text.includes(key), `response contains ${key}`);
  };

  const defaultFeedback = (input) => ({
    correctedText: `${input.text} (corrected)`,
    feedback: [{ type: 'grammar', original: 'a', suggestion: 'b', note: 'note' }],
    overallComment: 'Nice work!',
    tokenCount: 321,
    model: 'fake-model',
  });

  const account = async (name) => db.UserAccount.findByPk(id(name), { attributes: ['xp', 'level'], raw: true });

  const todayActivity = async (userId) =>
    db.UserDailyActivity.findOne({ where: { userId, activityDate: today() }, raw: true });

  const makeUser = async (name, profile) => {
    const account = await db.UserAccount.create({
      email: `test+journal-${name}-${crypto.randomUUID()}@example.com`,
      password: 'x',
      firstName: `Journal${name}`,
      lastName: 'Test',
    });
    // profession is NOT NULL in the imported schema (same as the other DB tests).
    if (profile) await db.UserProfile.create({ id: account.id, profession: 'Student', default_time_zone: TIME_ZONE, ...profile });
    users[name] = { account, cookie: await seedSession(account.id) };
  };
  const id = (name) => users[name].account.id;
  const KO = { native_language: 'English', target_language: 'Korean', target_language_proficiency: 'Intermediate' };

  before(async () => {
    server = createApp({ sessionStore: store }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    mock.method(llmGateway, 'generateJournalFeedback', async (input) => {
      gatewayCalls.push(structuredClone(input));
      return (gatewayImpl ?? defaultFeedback)(input);
    });

    if (!hasDb) return;
    await makeUser('ko', KO);
    await makeUser('limit', KO);
    await makeUser('failing', KO);
    await makeUser('en', { native_language: 'Korean', target_language: 'English', target_language_proficiency: null });
    await makeUser('noTarget', { native_language: 'English', target_language: null, target_language_proficiency: null });
    await makeUser('noProfile', null);
    await makeUser('history', KO);
    await makeUser('other', KO);
    await makeUser('parallel', KO);
    await makeUser('levelUp', KO);
    await makeUser('zeroXp', KO);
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
      await db.UserAccount.destroy({ where: { id: ids } }); // cascades to JournalEntry and daily activity
    }
    await db.sequelize.close().catch(() => {});
    await Promise.resolve(pool?.end?.()).catch(() => {});
  });

  it('401 on every route without a session', async () => {
    for (const [method, path] of [
      ['GET', '/today'], ['PUT', '/today'], ['POST', '/today/check'],
      ['GET', '/entries'], ['GET', '/entries/1'], ['DELETE', '/entries/1'],
    ]) {
      const res = await api(method, path, { body: method === 'PUT' || method === 'POST' ? {} : undefined });
      assert.equal(res.status, 401, `${method} ${path}`);
      assert.equal(res.body.code, 'UNAUTHENTICATED');
    }
    assert.equal(gatewayCalls.length, 0);
  });

  describe('with a database', { skip: !hasDb && 'DB_HOST is not set' }, () => {
    it('GET /today before writing: no entry, 3 checks', async () => {
      const res = await api('GET', '/today', { as: 'ko' });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { date: today(), entry: null, checksRemaining: 3 });
      assert.equal(res.headers.get('cache-control'), 'no-store');
    });

    it('PUT /today creates one row per day and saves over it; no AI call, no practice', async () => {
      const first = await api('PUT', '/today', { as: 'ko', body: { content: '  오늘 카페에 갔어요.  ', userId: id('other') } });
      assert.equal(first.status, 200);
      assert.equal(first.body.entry.content, '오늘 카페에 갔어요.');
      assert.equal(first.body.entry.targetLanguage, 'Korean');
      assert.equal(first.body.entry.entryDate, today());
      assert.equal(first.body.entry.editable, true);
      assert.equal(first.body.entry.feedbackStale, false);
      assertNoInternals(first.text);

      const second = await api('PUT', '/today', { as: 'ko', body: { content: '오늘 친구하고 카페에 갔어요.' } });
      assert.equal(second.body.entry.id, first.body.entry.id);
      assert.equal(await db.JournalEntry.count({ where: { userId: id('ko') } }), 1);
      assert.equal(await db.JournalEntry.count({ where: { userId: id('other') } }), 0, 'body.userId is ignored');
      assert.equal(gatewayCalls.length, 0);
      assert.equal(await todayActivity(id('ko')), null);
    });

    it('PUT /today: 400 for invalid content, 409 PROFILE_INCOMPLETE without a target language (P1)', async () => {
      assert.equal((await api('PUT', '/today', { as: 'ko', body: { content: ' ' } })).status, 400);
      assert.equal((await api('PUT', '/today', { as: 'ko', body: { content: 'x'.repeat(1001) } })).status, 400);
      for (const name of ['noTarget', 'noProfile']) {
        const res = await api('PUT', '/today', { as: name, body: { content: 'Hello' } });
        assert.equal(res.status, 409, name);
        assert.equal(res.body.code, 'PROFILE_INCOMPLETE');
      }
    });

    it('check: sends only the text, languages and level; stores feedback; counts one check (AC3)', async () => {
      const res = await api('POST', '/today/check', { as: 'ko', body: {} });
      assert.equal(res.status, 200);
      assert.deepEqual(gatewayCalls, [{ text: '오늘 친구하고 카페에 갔어요.', targetLanguage: 'Korean', nativeLanguage: 'English', level: 'Intermediate' }]);
      assert.equal(res.body.checksRemaining, 2);
      assert.equal(res.body.xpAwarded, DEFAULT_JOURNAL_DAILY_XP, 'the day\'s first check earns the daily XP (task 063)');
      const { entry } = res.body;
      assert.equal(entry.correctedText, '오늘 친구하고 카페에 갔어요. (corrected)');
      assert.equal(entry.feedback.length, 1);
      assert.equal(entry.overallComment, 'Nice work!');
      assert.equal(entry.checkCount, 1);
      assert.equal(entry.feedbackStale, false);
      assert.ok(entry.checkedAt);
      assertNoInternals(res.text);

      const row = await db.JournalEntry.findByPk(entry.id, { raw: true });
      assert.equal(row.checkedContent, '오늘 친구하고 카페에 갔어요.');
      assert.equal(row.tokenCount, 321);
      assert.equal(row.model, 'fake-model');
      assert.equal(Boolean(row.xpAwarded), true); // raw BOOLEAN is 1/0
      const activity = await todayActivity(id('ko'));
      assert.equal(activity.journalChecks, 1);
      assert.equal(activity.journalEntries, 1);
      assert.equal(activity.xpEarned, DEFAULT_JOURNAL_DAILY_XP);
      assert.deepEqual(await account('ko'), (({ xp, level }) => ({ xp, level }))(addXpToLevel(0, 1, DEFAULT_JOURNAL_DAILY_XP)));
    });

    it('editing after a check makes the feedback stale; a check with content saves it first and re-checks in place', async () => {
      const edited = await api('PUT', '/today', { as: 'ko', body: { content: '오늘 친구하고 카페에 갔어요. 커피가 맛있었어요.' } });
      assert.equal(edited.body.entry.feedbackStale, true);
      assert.equal(edited.body.entry.checkCount, 1);

      const res = await api('POST', '/today/check', { as: 'ko', body: { content: '새로운 내용이에요.' } });
      assert.equal(res.status, 200);
      assert.equal(gatewayCalls[0].text, '새로운 내용이에요.');
      assert.equal(res.body.entry.content, '새로운 내용이에요.');
      assert.equal(res.body.entry.checkCount, 2);
      assert.equal(res.body.entry.feedbackStale, false);
      assert.equal(res.body.checksRemaining, 1);
      assert.equal(res.body.xpAwarded, 0, 're-checks give nothing (task 063)');
      assert.equal((await todayActivity(id('ko'))).journalEntries, 1);
      assert.equal((await todayActivity(id('ko'))).xpEarned, DEFAULT_JOURNAL_DAILY_XP);
      assert.equal(await db.JournalEntry.count({ where: { userId: id('ko') } }), 1);
    });

    it('the 3rd check is allowed, the 4th gets 429 scope "user" without calling the AI, and still saves its content', async () => {
      await api('PUT', '/today', { as: 'limit', body: { content: 'Entry' } });
      for (let n = 1; n <= 3; n += 1) {
        const res = await api('POST', '/today/check', { as: 'limit' });
        assert.equal(res.status, 200, `check ${n}`);
        assert.equal(res.body.checksRemaining, 3 - n);
      }
      gatewayCalls = [];
      // The page sends the latest text with the check instead of a separate PUT ("save it, then
      // check", api.md), so a 429 must not lose it (D6KELE-101 review).
      const fourth = await api('POST', '/today/check', { as: 'limit', body: { content: 'Typed after the limit' } });
      assert.equal(fourth.status, 429);
      assert.equal(fourth.body.code, 'RATE_LIMITED');
      assert.equal(fourth.body.scope, 'user');
      assert.ok(fourth.body.retryAfterSeconds > 0 && fourth.body.retryAfterSeconds <= 86400);
      assert.equal(fourth.headers.get('retry-after'), String(fourth.body.retryAfterSeconds));
      assert.equal(gatewayCalls.length, 0);
      assert.equal((await todayActivity(id('limit'))).journalChecks, 3);
      const after = await api('GET', '/today', { as: 'limit' });
      assert.equal(after.body.checksRemaining, 0);
      assert.equal(after.body.entry.content, 'Typed after the limit');
      assert.equal(after.body.entry.feedbackStale, true);
    });

    it('two checks at once with no activity row yet: no deadlock, both counted (lock order, review R1)', async () => {
      await api('PUT', '/today', { as: 'parallel', body: { content: 'Entry' } });
      gatewayImpl = async (input) => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return defaultFeedback(input);
      };
      const results = await Promise.all([1, 2].map(() => api('POST', '/today/check', { as: 'parallel' })));
      assert.deepEqual(results.map((r) => r.status), [200, 200]);
      assert.deepEqual(results.map((r) => r.body.checksRemaining).sort(), [1, 2]);
      assert.equal((await todayActivity(id('parallel'))).journalChecks, 2);
      assert.equal((await db.JournalEntry.findOne({ where: { userId: id('parallel') }, raw: true })).checkCount, 2);
      // Only one of the two first checks earns the daily XP (task 063).
      assert.deepEqual(results.map((r) => r.body.xpAwarded).sort((a, b) => a - b), [0, DEFAULT_JOURNAL_DAILY_XP]);
      assert.equal((await todayActivity(id('parallel'))).journalEntries, 1);
      assert.equal((await account('parallel')).xp, DEFAULT_JOURNAL_DAILY_XP);
    });

    it('a failed AI call stores and counts nothing: 503, and 429 scope "service"', async () => {
      await api('PUT', '/today', { as: 'failing', body: { content: 'Entry' } });
      gatewayImpl = () => { throw new LlmError('AI_UNAVAILABLE', 'The AI tutor is not available right now.'); };
      const down = await api('POST', '/today/check', { as: 'failing' });
      assert.equal(down.status, 503);
      assert.equal(down.body.code, 'AI_UNAVAILABLE');

      gatewayImpl = () => { throw new LlmError('RATE_LIMITED', 'busy', { retryAfterSeconds: 42 }); };
      const busy = await api('POST', '/today/check', { as: 'failing' });
      assert.equal(busy.status, 429);
      assert.equal(busy.body.scope, 'service');
      assert.equal(busy.headers.get('retry-after'), '42');

      const row = await db.JournalEntry.findOne({ where: { userId: id('failing') }, raw: true });
      assert.equal(row.checkCount, 0);
      assert.equal(row.checkedAt, null);
      assert.equal(await todayActivity(id('failing')), null);
      assert.equal((await api('GET', '/today', { as: 'failing' })).body.checksRemaining, 3);
    });

    it('check: 404 with no entry today, 409 without a target language, Beginner when the level is missing (P1)', async () => {
      const none = await api('POST', '/today/check', { as: 'en' });
      assert.equal(none.status, 404);
      assert.equal(none.body.code, 'NOT_FOUND');

      for (const name of ['noTarget', 'noProfile']) {
        const res = await api('POST', '/today/check', { as: name, body: { content: 'Hello' } });
        assert.equal(res.status, 409, name);
        assert.equal(res.body.code, 'PROFILE_INCOMPLETE');
      }
      assert.equal(gatewayCalls.length, 0);

      const res = await api('POST', '/today/check', { as: 'en', body: { content: 'Today I go to school.' } });
      assert.equal(res.status, 200);
      assert.deepEqual(gatewayCalls, [{ text: 'Today I go to school.', targetLanguage: 'English', nativeLanguage: 'Korean', level: 'Beginner' }]);
    });

    it('the entry keeps its target language when the profile changes mid-day', async () => {
      await db.UserProfile.update({ target_language: 'English' }, { where: { id: id('ko') } });
      try {
        const res = await api('PUT', '/today', { as: 'ko', body: { content: '한국어로 써요.' } });
        assert.equal(res.body.entry.targetLanguage, 'Korean');
      } finally {
        await db.UserProfile.update({ target_language: 'Korean' }, { where: { id: id('ko') } });
      }
    });

    it('GET /entries: newest first, today included, keyset pages; past entries are read-only', async () => {
      const uid = id('history');
      const dates = [1, 2, 3, 4].map((n) => addDays(today(), -n));
      for (const entryDate of dates) {
        await db.JournalEntry.create({ userId: uid, entryDate, targetLanguage: 'Korean', content: `Entry ${entryDate} ${'가'.repeat(200)}` });
      }
      await api('PUT', '/today', { as: 'history', body: { content: 'Today' } });

      const page1 = await api('GET', '/entries?limit=2', { as: 'history' });
      assert.equal(page1.status, 200);
      assert.deepEqual(page1.body.entries.map((e) => e.entryDate), [today(), dates[0]]);
      assert.equal(page1.body.nextBefore, dates[0]);
      assert.equal(Array.from(page1.body.entries[1].preview).length, 120);
      assertNoInternals(page1.text);

      const page2 = await api('GET', `/entries?limit=2&before=${page1.body.nextBefore}`, { as: 'history' });
      assert.deepEqual(page2.body.entries.map((e) => e.entryDate), [dates[1], dates[2]]);
      const page3 = await api('GET', `/entries?limit=2&before=${page2.body.nextBefore}`, { as: 'history' });
      assert.deepEqual(page3.body.entries.map((e) => e.entryDate), [dates[3]]);
      assert.equal(page3.body.nextBefore, null);

      const past = page2.body.entries[0];
      const one = await api('GET', `/entries/${past.id}`, { as: 'history' });
      assert.equal(one.status, 200);
      assert.equal(one.body.entry.editable, false);
      assertNoInternals(one.text);

      assert.equal((await api('GET', '/entries?before=nope', { as: 'history' })).status, 400);
    });

    it('another user gets 403; unknown or malformed ids get 404', async () => {
      const mine = await db.JournalEntry.findOne({ where: { userId: id('ko') }, raw: true });
      for (const method of ['GET', 'DELETE']) {
        const res = await api(method, `/entries/${mine.id}`, { as: 'other' });
        assert.equal(res.status, 403, method);
        assert.equal(res.body.code, 'FORBIDDEN');
      }
      for (const path of ['/entries/999999999', '/entries/abc', '/entries/0']) {
        assert.equal((await api('GET', path, { as: 'ko' })).status, 404, path);
      }
      assert.ok(await db.JournalEntry.findByPk(mine.id), 'not deleted by the other user');
    });

    it("DELETE today's entry: 204, the day's activity stays (J1), and a new entry can be written", async () => {
      const before = await todayActivity(id('ko'));
      const mine = await db.JournalEntry.findOne({ where: { userId: id('ko') }, raw: true });
      const res = await api('DELETE', `/entries/${mine.id}`, { as: 'ko' });
      assert.equal(res.status, 204);
      assert.equal(await db.JournalEntry.findByPk(mine.id), null);
      assert.deepEqual(await todayActivity(id('ko')), before);

      const today1 = await api('GET', '/today', { as: 'ko' });
      assert.equal(today1.body.entry, null);
      assert.equal(today1.body.checksRemaining, 1, 'deleting does not give checks back');
      const again = await api('PUT', '/today', { as: 'ko', body: { content: '다시 써요.' } });
      assert.equal(again.status, 200);
      assert.notEqual(again.body.entry.id, mine.id);

      // J2: the once-a-day guard is the day, not the entry.
      const xpBefore = await account('ko');
      const check = await api('POST', '/today/check', { as: 'ko' });
      assert.equal(check.status, 200);
      assert.equal(check.body.xpAwarded, 0);
      assert.deepEqual(await account('ko'), xpBefore);
      assert.equal((await todayActivity(id('ko'))).journalEntries, 1);
      assert.equal(Boolean((await db.JournalEntry.findByPk(again.body.entry.id, { raw: true })).xpAwarded), false);
    });

    it('a day with only a checked journal entry is a practice day with one activity (task 063, AC1)', async () => {
      // 'en' checked one entry today and did nothing else.
      const res = await api('GET', '/summary?range=7d', { as: 'en', prefix: '/api/dashboard' });
      assert.equal(res.status, 200);
      assert.equal(res.body.streak.practicedToday, true);
      assert.equal(res.body.streak.days, 1);
      const point = res.body.trends.points.at(-1);
      assert.equal(point.date, today());
      assert.equal(point.activities, 1);
      assert.equal(point.xpEarned, DEFAULT_JOURNAL_DAILY_XP);
    });

    it('the daily XP uses the level-up rule (task 063, AC2)', async () => {
      const almost = xpForLevel(1) - 3;
      await db.UserAccount.update({ xp: almost, level: 1 }, { where: { id: id('levelUp') } });
      const res = await api('POST', '/today/check', { as: 'levelUp', body: { content: 'Entry' } });
      assert.equal(res.body.xpAwarded, DEFAULT_JOURNAL_DAILY_XP);
      assert.deepEqual(await account('levelUp'), { xp: DEFAULT_JOURNAL_DAILY_XP - 3, level: 2 });
    });

    it('JOURNAL_DAILY_XP=0: the first check still counts as practice, with no XP', async () => {
      await api('PUT', '/today', { as: 'zeroXp', body: { content: 'Entry' } });
      const fakeGateway = { generateJournalFeedback: async (input) => defaultFeedback(input) };
      const result = await journalService.checkToday(id('zeroXp'), {}, { env: { JOURNAL_DAILY_XP: '0' }, gateway: fakeGateway });
      assert.equal(result.xpAwarded, 0);
      assert.equal(result.checksRemaining, 2);
      const activity = await todayActivity(id('zeroXp'));
      assert.equal(activity.journalEntries, 1);
      assert.equal(activity.xpEarned, 0);
      assert.deepEqual(await account('zeroXp'), { xp: 0, level: 1 });
    });
  });
});
