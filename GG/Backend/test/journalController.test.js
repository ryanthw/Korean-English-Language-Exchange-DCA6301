// Unit tests for the Writing Journal controller (task 062, D6KELE-101): validation and the error
// mapping, with a fake service and fake req/res. No database, no Gemini.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createJournalController, parseListQuery, parseId } from '../src/controller/journalController.js';
import { JournalError, MAX_JOURNAL_CHARS } from '../src/Service/journalService.js';
import { LlmError } from '../src/Service/llmGateway.js';

function fakeRes() {
  return {
    statusCode: null,
    body: undefined,
    headers: {},
    set(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end() { return this; },
  };
}

/** A fake service: every method records its arguments and runs `impl` (or returns `{ ok: name }`). */
function fakeService(impl = {}) {
  const calls = [];
  const method = (name) => async (...args) => {
    calls.push({ name, args });
    if (impl[name]) return impl[name](...args);
    return { ok: name };
  };
  return {
    calls,
    getToday: method('getToday'),
    saveToday: method('saveToday'),
    checkToday: method('checkToday'),
    listEntries: method('listEntries'),
    getEntry: method('getEntry'),
    deleteEntry: method('deleteEntry'),
  };
}

const req = ({ body, query = {}, params = {}, userId = 5 } = {}) => ({ user: { id: userId }, body, query, params });

async function call(handlerName, request, impl) {
  const service = fakeService(impl);
  const res = fakeRes();
  await createJournalController(service)[handlerName](request, res);
  return { res, calls: service.calls };
}

describe('validation', () => {
  it('PUT /today: content is required, trimmed, 1–1000 characters', async () => {
    for (const body of [undefined, {}, { content: '' }, { content: '   ' }, { content: 42 }, { content: 'x'.repeat(MAX_JOURNAL_CHARS + 1) }]) {
      const { res, calls } = await call('saveToday', req({ body }));
      assert.equal(res.statusCode, 400, JSON.stringify(body)?.slice(0, 40));
      assert.equal(res.body.code, 'VALIDATION_ERROR');
      assert.equal(res.body.details[0].path, 'content');
      assert.equal(calls.length, 0);
    }
    const { res, calls } = await call('saveToday', req({ body: { content: `  ${'가'.repeat(MAX_JOURNAL_CHARS)}  ` } }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls[0].args, [5, '가'.repeat(MAX_JOURNAL_CHARS)]);
  });

  it('identity is req.user.id; a userId in the body is ignored', async () => {
    const { calls } = await call('saveToday', req({ body: { content: 'hi', userId: 99 } }));
    assert.equal(calls[0].args[0], 5);
  });

  it('POST /today/check: content is optional, and validated when given', async () => {
    for (const body of [undefined, {}]) {
      const { res, calls } = await call('checkToday', req({ body }));
      assert.equal(res.statusCode, 200);
      assert.deepEqual(calls[0].args, [5, { content: undefined }]);
    }
    const ok = await call('checkToday', req({ body: { content: ' new text ' } }));
    assert.deepEqual(ok.calls[0].args, [5, { content: 'new text' }]);
    const bad = await call('checkToday', req({ body: { content: '' } }));
    assert.equal(bad.res.statusCode, 400);
    assert.equal(bad.calls.length, 0);
  });

  it('GET /entries: before is a real YYYY-MM-DD date, limit a positive whole number capped at 50', () => {
    assert.deepEqual(parseListQuery({}), { before: null, limit: 20 });
    assert.deepEqual(parseListQuery({ before: '2026-12-01', limit: '5' }), { before: '2026-12-01', limit: 5 });
    assert.deepEqual(parseListQuery({ limit: '500' }), { before: null, limit: 50 });
    for (const query of [{ before: '2026-13-01' }, { before: '2026-02-30' }, { before: 'yesterday' }, { limit: '0' }, { limit: '-1' }, { limit: '2.5' }, { limit: ['1', '2'] }]) {
      assert.throws(() => parseListQuery(query), (err) => err instanceof JournalError && err.status === 400, JSON.stringify(query));
    }
  });

  it('GET /entries returns 400 for a bad query', async () => {
    const { res, calls } = await call('listEntries', req({ query: { before: 'nope' } }));
    assert.equal(res.statusCode, 400);
    assert.equal(calls.length, 0);
  });

  it('path ids: only positive integers; anything else is passed as null (the service answers 404)', () => {
    assert.equal(parseId('12'), 12);
    for (const value of ['0', '-1', '1.5', '1e3', 'abc', '012', '']) assert.equal(parseId(value), null, value);
  });
});

describe('responses and error mapping', () => {
  it('success codes and no-store', async () => {
    const today = await call('getToday', req());
    assert.equal(today.res.statusCode, 200);
    assert.equal(today.res.headers['Cache-Control'], 'no-store');
    const del = await call('deleteEntry', req({ params: { id: '3' } }));
    assert.equal(del.res.statusCode, 204);
    assert.deepEqual(del.calls[0].args, [5, 3]);
  });

  const throwing = (err) => ({ getEntry: async () => { throw err; }, checkToday: async () => { throw err; } });

  for (const [status, code] of [[403, 'FORBIDDEN'], [404, 'NOT_FOUND'], [409, 'PROFILE_INCOMPLETE']]) {
    it(`JournalError ${status} ${code}`, async () => {
      const { res } = await call('getEntry', req({ params: { id: '3' } }), throwing(new JournalError(status, code, 'msg')));
      assert.equal(res.statusCode, status);
      assert.deepEqual(res.body, { message: 'msg', code });
    });
  }

  it('429 from the user limit: scope "user" and Retry-After', async () => {
    const err = new JournalError(429, 'RATE_LIMITED', 'limit', { retryAfterSeconds: 3600, scope: 'user' });
    const { res } = await call('checkToday', req(), throwing(err));
    assert.equal(res.statusCode, 429);
    assert.deepEqual(res.body, { message: 'limit', code: 'RATE_LIMITED', retryAfterSeconds: 3600, scope: 'user' });
    assert.equal(res.headers['Retry-After'], '3600');
  });

  it('429 from the gateway: scope "service" and Retry-After', async () => {
    const { res } = await call('checkToday', req(), throwing(new LlmError('RATE_LIMITED', 'busy', { retryAfterSeconds: 60 })));
    assert.equal(res.statusCode, 429);
    assert.deepEqual(res.body, { message: 'busy', code: 'RATE_LIMITED', retryAfterSeconds: 60, scope: 'service' });
    assert.equal(res.headers['Retry-After'], '60');
  });

  it('503 AI_UNAVAILABLE from the gateway', async () => {
    const { res } = await call('checkToday', req(), throwing(new LlmError('AI_UNAVAILABLE', 'down')));
    assert.equal(res.statusCode, 503);
    assert.deepEqual(res.body, { message: 'down', code: 'AI_UNAVAILABLE' });
  });

  it('an unexpected error is a 500 without its text', async (t) => {
    t.mock.method(console, 'error', () => {});
    const { res } = await call('getEntry', req({ params: { id: '1' } }), throwing(new Error('ER_SECRET_TABLE_DETAILS')));
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { message: 'Internal server error' });
  });
});
