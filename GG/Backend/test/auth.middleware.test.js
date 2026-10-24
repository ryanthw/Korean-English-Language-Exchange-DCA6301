import { test, describe, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  requireAuth,
  requireAuthExceptPublic,
  self,
  selfAny,
  devOnly,
} from '../src/middleware/auth.js';
import { requireTrustedOrigin } from '../src/middleware/origin.js';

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

describe('selfAny()', () => {
  const guard = selfAny('body.user1_id', 'body.user2_id');

  test('either side matching passes, including string vs number', () => {
    assert.equal(run(guard, { user: { id: 7 }, body: { user1_id: '7', user2_id: 8 } }).nextCalled, true);
    assert.equal(run(guard, { user: { id: 7 }, body: { user1_id: 8, user2_id: '7' } }).nextCalled, true);
  });

  test('neither side matching → 403 FORBIDDEN', () => {
    const { res, nextCalled } = run(guard, { user: { id: 7 }, body: { user1_id: 8, user2_id: 9 } });
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });

  test('one side absent: the present side must match', () => {
    assert.equal(run(guard, { user: { id: 7 }, body: { user1_id: 7 } }).nextCalled, true);
    assert.equal(run(guard, { user: { id: 7 }, body: { user2_id: 8 } }).res.statusCode, 403);
  });

  test('all absent are left to the handler', () => {
    assert.equal(run(guard, { user: { id: 7 }, body: {} }).nextCalled, true);
    assert.equal(run(guard, { user: { id: 7 } }).nextCalled, true);
  });

  test('no req.user → 401', () => {
    assert.equal(run(guard, { body: { user1_id: 7 } }).res.statusCode, 401);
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

describe('requireTrustedOrigin', () => {
  const OURS = 'https://languagematchmaker.modlangs.gatech.edu';
  const guard = requireTrustedOrigin((origin) => origin === OURS);
  const req = (method, headers = {}) => ({
    method,
    get: (name) => ({ host: 'api.example.test', ...headers })[name.toLowerCase()],
  });

  test('safe methods pass from any origin', () => {
    assert.equal(run(guard, req('GET', { origin: 'https://evil.gatech.edu' })).nextCalled, true);
  });

  test('a write from an allowed origin passes', () => {
    assert.equal(run(guard, req('POST', { origin: OURS })).nextCalled, true);
  });

  test('a write from the API\'s own host passes', () => {
    assert.equal(run(guard, req('PUT', { origin: 'https://api.example.test' })).nextCalled, true);
  });

  test('a write from another gatech.edu site → 403 FORBIDDEN', () => {
    const { res, nextCalled } = run(guard, req('POST', { origin: 'https://evil.gatech.edu' }));
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, 'FORBIDDEN');
  });

  test('falls back to Referer when Origin is missing', () => {
    assert.equal(run(guard, req('DELETE', { referer: `${OURS}/settings` })).nextCalled, true);
    assert.equal(run(guard, req('DELETE', { referer: 'https://evil.gatech.edu/x' })).nextCalled, false);
  });

  test('"null" Origin and an unparseable Referer are rejected', () => {
    assert.equal(run(guard, req('POST', { origin: 'null' })).nextCalled, false);
    assert.equal(run(guard, req('POST', { referer: 'not a url' })).nextCalled, false);
  });

  test('no Origin and no Referer (non-browser client) passes', () => {
    assert.equal(run(guard, req('POST')).nextCalled, true);
  });
});

describe('assertSessionSecretConfigured', () => {
  let assertSessionSecretConfigured;
  let originalEnv;
  let originalSecret;
  before(async () => {
    // Import first: loading the models runs dotenv, which would refill a deleted SESSION_SECRET.
    ({ assertSessionSecretConfigured } = await import('../src/config/session.js'));
    originalEnv = process.env.NODE_ENV;
    originalSecret = process.env.SESSION_SECRET;
  });
  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  });
  const check = async () => assertSessionSecretConfigured();

  test('production rejects a missing, placeholder or short secret', async () => {
    process.env.NODE_ENV = 'production';
    for (const secret of [undefined, 'change_me_to_a_long_random_string', 'short-secret']) {
      if (secret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = secret;
      await assert.rejects(check, /SESSION_SECRET/, String(secret));
    }
  });

  test('production accepts a long random secret; development accepts anything', async () => {
    process.env.NODE_ENV = 'production';
    process.env.SESSION_SECRET = 'x'.repeat(32);
    await check();
    process.env.NODE_ENV = 'development';
    process.env.SESSION_SECRET = 'change_me_to_a_long_random_string';
    await check();
  });
});
