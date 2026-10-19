import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  requireAuth,
  requireAuthExceptPublic,
  self,
  devOnly,
} from '../src/middleware/auth.js';

const fakeRes = () => {
  const res = { statusCode: 200, body: undefined };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.body = body;
    return res;
  };
  return res;
};

// Runs a middleware and reports whether it called next() and what it answered.
const run = (mw, req) => {
  const res = fakeRes();
  let nextCalled = false;
  mw(req, res, () => {
    nextCalled = true;
  });
  return { res, nextCalled, req };
};

describe('requireAuth', () => {
  test('no session → 401 UNAUTHENTICATED', () => {
    const { res, nextCalled } = run(requireAuth, { session: {} });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.code, 'UNAUTHENTICATED');
    assert.equal(typeof res.body.message, 'string');
  });

  test('missing req.session → 401', () => {
    const { res, nextCalled } = run(requireAuth, {});
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
  });

  test('session user → next() and numeric req.user.id', () => {
    const { nextCalled, req } = run(requireAuth, { session: { userId: '7' } });
    assert.equal(nextCalled, true);
    assert.deepEqual(req.user, { id: 7 });
  });
});

describe('requireAuthExceptPublic', () => {
  const anon = (method, originalUrl) => ({ method, originalUrl, session: {} });

  for (const [method, url] of [
    ['POST', '/api/login'],
    ['POST', '/api/logout'],
    ['POST', '/api/v1/register'],
    ['GET', '/api/auth/me'],
    ['GET', '/api/auth/me?x=1'],
    ['POST', '/API/Login/'],
  ]) {
    test(`${method} ${url} is public`, () => {
      assert.equal(run(requireAuthExceptPublic, anon(method, url)).nextCalled, true);
    });
  }

  for (const [method, url] of [
    ['GET', '/api/v1/friends/1'],
    ['GET', '/api/login'],
    ['DELETE', '/api/v1/delete-user/1'],
    ['POST', '/api/games/award-xp'],
  ]) {
    test(`${method} ${url} needs a session`, () => {
      const { res, nextCalled } = run(requireAuthExceptPublic, anon(method, url));
      assert.equal(nextCalled, false);
      assert.equal(res.statusCode, 401);
    });
  }
});

describe('self()', () => {
  const guard = self('params.userId', 'body.senderId');

  test('matching id passes, including string vs number', () => {
    const { nextCalled } = run(guard, { user: { id: 7 }, params: { userId: '7' }, body: { senderId: 7 } });
    assert.equal(nextCalled, true);
  });

  test('mismatched id → 403 FORBIDDEN', () => {
    const { res, nextCalled } = run(guard, { user: { id: 7 }, params: { userId: '8' }, body: {} });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });

  test('any one mismatched location → 403', () => {
    const { res } = run(guard, { user: { id: 7 }, params: { userId: '7' }, body: { senderId: 9 } });
    assert.equal(res.statusCode, 403);
  });

  test('absent values are left to the handler', () => {
    assert.equal(run(guard, { user: { id: 7 }, params: {}, body: {} }).nextCalled, true);
    assert.equal(run(guard, { user: { id: 7 }, params: { userId: '' } }).nextCalled, true);
  });

  test('non-numeric id → 403', () => {
    assert.equal(run(guard, { user: { id: 7 }, params: { userId: 'abc' } }).res.statusCode, 403);
  });

  test('no req.user → 401', () => {
    assert.equal(run(guard, { params: { userId: '7' } }).res.statusCode, 401);
  });
});

describe('devOnly', () => {
  const originalEnv = process.env.NODE_ENV;
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  test('allowed outside production', () => {
    process.env.NODE_ENV = 'development';
    assert.equal(run(devOnly, {}).nextCalled, true);
  });

  test('403 FORBIDDEN in production', () => {
    process.env.NODE_ENV = 'production';
    const { res, nextCalled } = run(devOnly, {});
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });
});
