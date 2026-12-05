// AI Assistant and translator error responses are safe to show users (D6KELE-126, task 089):
// no API-key instructions, no URLs, no raw error messages. No Gemini and no MySQL.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';

// Empty before the controllers load, so both take their "not configured" path (dotenv keeps it).
process.env.GEMINI_API_KEY = '';
const assistant = await import('../src/controller/aiAssistantController.js');
const translator = await import('../src/controller/translateController.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');

const SECRET = 'ER_NO_SUCH_TABLE: SELECT secret_column FROM internal_table';
/** True if a response body has operator text in it. */
const unsafe = (body) => /GEMINI_API_KEY|https?:\/\/|\.env|restart|ER_NO_SUCH_TABLE|secret_column/i.test(JSON.stringify(body));

const fakeRes = () => {
  const res = { statusCode: 200, body: undefined };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.set = () => res;
  return res;
};

let restoreConsole;
before(() => {
  const saved = { error: console.error, warn: console.warn, log: console.log };
  console.error = () => {};
  console.warn = () => {};
  console.log = () => {};
  restoreConsole = () => Object.assign(console, saved);
});
after(async () => {
  restoreConsole();
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});

describe('AI Assistant chat errors', () => {
  it('a rejected key → 503 GEMINI_KEY_REVOKED with a plain message', () => {
    const { status, body } = assistant.chatErrorResponse(new Error('[GoogleGenerativeAI Error]: [403 Forbidden] Your API key was reported as leaked.'));
    assert.equal(status, 503);
    assert.deepEqual(body, { code: 'GEMINI_KEY_REVOKED', error: assistant.UNAVAILABLE_ERROR });
  });

  it('a quota error → 503 GEMINI_QUOTA, "busy"', () => {
    const { status, body } = assistant.chatErrorResponse(new Error('[429 Too Many Requests] You exceeded your current quota. https://ai.dev/rate-limit'));
    assert.equal(status, 503);
    assert.deepEqual(body, { code: 'GEMINI_QUOTA', error: assistant.BUSY_ERROR });
  });

  it('anything else → 500 with a generic message, never err.message', () => {
    const { status, body } = assistant.chatErrorResponse(new Error(SECRET));
    assert.equal(status, 500);
    assert.deepEqual(body, { error: assistant.GENERIC_ERROR });
  });

  it('no API key → 503 AI_UNAVAILABLE without setup instructions', async () => {
    const res = fakeRes();
    await assistant.chatWithAssistant({ body: { message: 'hi', userId: 1 }, user: { id: 1 } }, res);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.body, { code: 'AI_UNAVAILABLE', error: assistant.UNAVAILABLE_ERROR });
  });

  it('none of the messages has operator text', () => {
    for (const text of [assistant.GENERIC_ERROR, assistant.UNAVAILABLE_ERROR, assistant.BUSY_ERROR]) {
      assert.equal(unsafe({ text }), false, text);
    }
  });
});

describe('AI Assistant history endpoints', () => {
  it('a database error → 500 generic message, not the SQL error', async () => {
    const original = db.AIChatModel.findAll;
    db.AIChatModel.findAll = async () => { throw new Error(SECRET); };
    try {
      const res = fakeRes();
      await assistant.getAllAIChats({ params: { userId: '1' } }, res);
      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, { error: assistant.GENERIC_ERROR });
    } finally {
      db.AIChatModel.findAll = original;
    }
  });

  it('loading an unknown chat → 404 (was a 500)', async () => {
    const original = db.AIChatModel.findByPk;
    db.AIChatModel.findByPk = async () => null;
    try {
      const res = fakeRes();
      await assistant.loadConversationFromDB({ body: { chatId: 999, userId: 1 } }, res);
      assert.equal(res.statusCode, 404);
      assert.equal(unsafe(res.body), false);
    } finally {
      db.AIChatModel.findByPk = original;
    }
  });
});

describe('translator errors', () => {
  it('quota → 429 "busy"; rejected key → 503; other → 500 "Translation failed."', () => {
    assert.deepEqual(translator.translateErrorResponse(new Error('429 quota exceeded')), { status: 429, body: { error: translator.BUSY_ERROR } });
    assert.deepEqual(translator.translateErrorResponse(new Error('403 API key not valid')), { status: 503, body: { error: translator.UNAVAILABLE_ERROR } });
    assert.deepEqual(translator.translateErrorResponse(new Error(SECRET)), { status: 500, body: { error: 'Translation failed.' } });
  });

  it('no API key → 503 without setup instructions', async () => {
    const res = fakeRes();
    await translator.translate({ body: { text: 'hello', to: 'ko' }, user: { id: 1 } }, res);
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.body, { error: translator.UNAVAILABLE_ERROR });
    assert.equal(unsafe(res.body), false);
  });
});
