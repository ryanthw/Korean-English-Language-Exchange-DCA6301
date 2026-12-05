// Unit tests for the async error safety net (task 082, D6KELE-74).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import express from 'express';
import {
  wrapHandler,
  wrapAsyncRouter,
  errorHandler,
  installProcessHandlers,
} from '../src/middleware/asyncErrors.js';

const fakeRes = (headersSent = false) => ({
  headersSent,
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

describe('wrapHandler', () => {
  test('a rejected handler passes the error to next', async () => {
    const err = new Error('boom');
    const wrapped = wrapHandler(async () => { throw err; });
    const got = await new Promise((resolve) => wrapped({}, {}, resolve));
    assert.equal(got, err);
  });

  test('a handler that resolves never calls next', async () => {
    let nextCalls = 0;
    const wrapped = wrapHandler(async (req, res) => res.json('ok'));
    const res = fakeRes();
    await wrapped({}, res, () => { nextCalls += 1; });
    assert.equal(res.body, 'ok');
    assert.equal(nextCalls, 0);
  });

  test('a sync handler keeps its return value and middleware can still call next', () => {
    assert.equal(wrapHandler(() => 42)({}, {}, () => {}), 42);
    let called = false;
    wrapHandler((req, res, next) => next())({}, {}, () => { called = true; });
    assert.ok(called);
  });

  test('error middleware, routers and non-functions are returned unchanged', () => {
    const errMw = (err, req, res, next) => next(err);
    const router = express.Router();
    assert.equal(wrapHandler(errMw), errMw);
    assert.equal(wrapHandler(router), router);
    assert.equal(wrapHandler('/path'), '/path');
  });
});

describe('wrapAsyncRouter', () => {
  const run = async (router, method, url) => {
    const app = express();
    app.use(router);
    app.use(errorHandler);
    const server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, signal: AbortSignal.timeout(3000) });
      return { status: res.status, body: await res.json() };
    } finally {
      server.close();
    }
  };

  test('rejections from route handlers, handler arrays and use() become the generic 500', async (t) => {
    t.mock.method(console, 'error', () => {});
    const router = wrapAsyncRouter(express.Router());
    const fail = async () => { throw new Error('SECRET_DETAIL'); };
    router.get('/one', fail);
    router.post('/array', [(req, res, next) => next(), fail]);
    router.use('/mw', fail);

    for (const [method, url] of [['GET', '/one'], ['POST', '/array'], ['GET', '/mw/x']]) {
      const res = await run(router, method, url);
      assert.equal(res.status, 500, url);
      assert.deepEqual(res.body, { message: 'Internal server error' });
    }
  });

  test('normal responses are unchanged', async () => {
    const router = wrapAsyncRouter(express.Router());
    router.get('/ok', async (req, res) => res.status(201).json({ ok: true }));
    assert.deepEqual(await run(router, 'GET', '/ok'), { status: 201, body: { ok: true } });
  });
});

describe('errorHandler', () => {
  test('an unknown error is a generic 500, and only its message is logged', (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    const err = Object.assign(new Error('SECRET_DETAIL'), { sql: 'SELECT SECRET_SQL' });
    const res = fakeRes();
    errorHandler(err, { method: 'GET', path: '/x' }, res, () => assert.fail('must not call next'));
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { message: 'Internal server error' });
    const text = JSON.stringify(logged.mock.calls.map((c) => c.arguments));
    assert.ok(text.includes('SECRET_DETAIL'));
    assert.ok(!text.includes('SECRET_SQL'));
  });

  test('a 4xx from a library keeps its status, with no error text', (t) => {
    t.mock.method(console, 'error', () => {});
    const res = fakeRes();
    errorHandler(Object.assign(new Error('Unexpected token } in JSON'), { status: 400 }), { method: 'POST', path: '/x' }, res, () => {});
    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { message: 'Bad Request' });
  });

  test('after headers are sent it hands the error to Express', (t) => {
    t.mock.method(console, 'error', () => {});
    const err = new Error('late');
    let passed;
    const res = fakeRes(true);
    errorHandler(err, { method: 'GET', path: '/x' }, res, (e) => { passed = e; });
    assert.equal(passed, err);
    assert.equal(res.statusCode, null);
  });
});

describe('installProcessHandlers', () => {
  test('an unhandled rejection is logged and the process keeps running', (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    const proc = new EventEmitter();
    const exits = [];
    installProcessHandlers(proc, { exit: (code) => exits.push(code) });
    proc.emit('unhandledRejection', new Error('stray'), Promise.resolve());
    assert.deepEqual(exits, []);
    assert.ok(JSON.stringify(logged.mock.calls[0].arguments).includes('stray'));
  });

  test('an uncaught exception is logged and exits with 1', (t) => {
    t.mock.method(console, 'error', () => {});
    const proc = new EventEmitter();
    const exits = [];
    installProcessHandlers(proc, { exit: (code) => exits.push(code) });
    proc.emit('uncaughtException', new Error('broken'));
    assert.deepEqual(exits, [1]);
  });
});
