// The AI Assistant doesn't write users' messages, request bodies or tool results to the server log
// (D6KELE-122 logging slice, task 091). No Gemini, no MySQL: the SDK's fetch fails at once.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// A non-empty fake key, so the controller gets past its "not configured" check and runs the
// Gemini calls, which then fail on the stubbed fetch below.
process.env.GEMINI_API_KEY = 'test-only-fake-key';
const assistant = await import('../src/controller/aiAssistantController.js');
const { default: db } = await import('../src/models/index.js');
const { pool } = await import('../src/config/connectDB.js');

const SECRET_MESSAGE = 'my private message 7f3a about Minji Kim';
const logged = [];
const saved = {};
before(() => {
  Object.assign(saved, { fetch: globalThis.fetch, log: console.log, warn: console.warn, error: console.error });
  globalThis.fetch = async () => { throw new TypeError('fetch blocked in test'); };
  const capture = (...args) => logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a, Object.getOwnPropertyNames(a ?? {})))).join(' '));
  console.log = capture;
  console.warn = capture;
  console.error = capture;
});
after(async () => {
  Object.assign(console, { log: saved.log, warn: saved.warn, error: saved.error });
  globalThis.fetch = saved.fetch;
  await db.sequelize.close().catch(() => {});
  await Promise.resolve(pool?.end?.()).catch(() => {});
});

const fakeRes = () => {
  const res = { statusCode: 200 };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};

describe('AI Assistant logging', () => {
  test('a chat message is not written to the log (it used to be logged twice)', async () => {
    const res = fakeRes();
    await assistant.chatWithAssistant({ body: { message: SECRET_MESSAGE, userId: 77 }, user: { id: 77 } }, res);
    assert.ok(res.statusCode >= 500, 'the Gemini call failed as intended');
    assert.ok(logged.length > 0, 'the failure itself is still logged');
    for (const line of logged) assert.doesNotMatch(line, /7f3a|Minji/, line);
    await assistant.clearConversation({ body: { userId: 77 } }, fakeRes());
  });

  test('no log call prints the request body, the message, names, or tool results and arguments', () => {
    const source = ['../src/controller/aiAssistantController.js', '../src/mcp/tools/scheduleMeeting.js']
      .map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');
    const logCalls = source.match(/console\.(log|warn|error)\([^;]*\);/g) ?? [];
    // Check the arguments, not the wording: drop plain string text, keep template ${...} parts.
    const argsOnly = (call) => call
      .replace(/`[^`]*`/g, (tpl) => (tpl.match(/\$\{[^}]*\}/g) ?? []).join(' '))
      .replace(/"[^"]*"|'[^']*'/g, '""');
    assert.ok(logCalls.length > 5, 'found the log calls');
    for (const call of logCalls) {
      assert.doesNotMatch(argsOnly(call), /req\.body|userMessage|\bmessage\b|toolResult|targetUserName|criteria|chatId|firstName|lastName/, call);
    }
  });
});
