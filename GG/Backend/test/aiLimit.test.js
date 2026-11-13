// Unit tests for the v5 AI limit pieces (task 040): the 429 body, the non-fatal counter write and the
// route middleware. The DB path is covered by test/aiLimitV5.http.test.js.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rateLimitedBody, recordAiOtherCall } from '../src/Service/tutorLimits.js';
import { requireAiAllowance } from '../src/middleware/aiLimit.js';

const fakeRes = () => {
  const res = { headers: {}, statusCode: 200, body: undefined };
  res.set = (k, v) => { res.headers[k] = v; return res; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
};

describe('rateLimitedBody', () => {
  it('has the same shape as the tutor 429 (api.md)', () => {
    const body = rateLimitedBody({ retryAfterSeconds: 3600, limit: 20 });
    assert.deepEqual(Object.keys(body).sort(), ['code', 'message', 'retryAfterSeconds', 'scope']);
    assert.equal(body.code, 'RATE_LIMITED');
    assert.equal(body.scope, 'user');
    assert.equal(body.retryAfterSeconds, 3600);
  });
});

describe('recordAiOtherCall', () => {
  it('adds one aiOtherCalls for the user', async () => {
    const calls = [];
    await recordAiOtherCall(7, { record: async (...args) => { calls.push(args); } });
    assert.deepEqual(calls, [[7, { aiOtherCalls: 1 }]]);
  });

  it('swallows a failed write (non-fatal)', async (t) => {
    t.mock.method(console, 'error', () => {});
    await recordAiOtherCall(7, { record: async () => { throw new Error('db down'); } });
  });
});

describe('requireAiAllowance', () => {
  it('calls next when under the limit, checking the session user and kind', async () => {
    const seen = [];
    const mw = requireAiAllowance('other', { check: async (id, kind) => { seen.push([id, kind]); return null; } });
    let nexted = 0;
    await mw({ user: { id: 5 } }, fakeRes(), () => { nexted += 1; });
    assert.equal(nexted, 1);
    assert.deepEqual(seen, [[5, 'other']]);
  });

  it('answers 429 with the body and Retry-After when over the limit', async () => {
    const mw = requireAiAllowance('other', { check: async () => ({ retryAfterSeconds: 120, limit: 20 }) });
    const res = fakeRes();
    let nexted = 0;
    await mw({ user: { id: 5 } }, res, () => { nexted += 1; });
    assert.equal(nexted, 0);
    assert.equal(res.statusCode, 429);
    assert.equal(res.headers['Retry-After'], '120');
    assert.equal(res.body.code, 'RATE_LIMITED');
    assert.equal(res.body.scope, 'user');
    assert.equal(res.body.retryAfterSeconds, 120);
  });

  it('fails closed: a check error goes to next(err), not to the controller', async () => {
    const boom = new Error('db down');
    const mw = requireAiAllowance('other', { check: async () => { throw boom; } });
    const errors = [];
    await mw({ user: { id: 5 } }, fakeRes(), (e) => errors.push(e));
    assert.deepEqual(errors, [boom]);
  });
});
