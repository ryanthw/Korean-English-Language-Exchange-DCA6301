// Safety net for errors that escape a handler (task 082, D6KELE-74).
//
// Express 4 doesn't catch a rejected async handler, and Node ends the process on an unhandled
// rejection, so one unguarded `await` used to take down every user's in-flight requests.
// - wrapAsyncRouter(router): every handler registered on the router passes a rejection to next(err).
// - errorHandler: the last middleware; a generic 500 that never includes error details.
// - installProcessHandlers(): log a stray rejection and keep serving; exit on an uncaught exception.
import { STATUS_CODES } from 'node:http';

const ROUTE_METHODS = ['all', 'get', 'post', 'put', 'patch', 'delete', 'use'];

/** A sub-router or app passed to router.use() handles its own errors; don't wrap it. */
const isRouter = (fn) => typeof fn.handle === 'function' && Array.isArray(fn.stack);

/** Wraps one handler so a returned promise that rejects goes to next(err). */
export function wrapHandler(fn) {
  // Error middleware is recognised by its 4 parameters; leave it alone.
  if (typeof fn !== 'function' || fn.length === 4 || isRouter(fn)) return fn;
  return function asyncSafe(req, res, next) {
    const result = fn.call(this, req, res, next);
    if (result && typeof result.then === 'function') {
      result.then(undefined, next);
    }
    return result;
  };
}

const wrapArg = (arg) => (Array.isArray(arg) ? arg.map(wrapArg) : wrapHandler(arg));

/**
 * Makes every handler later registered on `router` (get/post/put/patch/delete/all/use) async-safe.
 * Returns the same router, so a route file can write `const router = wrapAsyncRouter(express.Router())`.
 */
export function wrapAsyncRouter(router) {
  for (const method of ROUTE_METHODS) {
    const original = router[method];
    router[method] = function (...args) {
      return original.apply(this, args.map(wrapArg));
    };
  }
  return router;
}

/**
 * The app's last middleware. A 4xx error from a library (e.g. malformed JSON from express.json())
 * keeps its status; anything else is the generic 500. Only err.message is logged: Sequelize errors
 * carry the SQL, which can include user text. Express needs all 4 parameters to treat it as error middleware.
 */
export function errorHandler(err, req, res, next) {
  const status = Number(err?.status ?? err?.statusCode);
  const clientError = Number.isInteger(status) && status >= 400 && status < 500;
  if (!clientError) {
    console.error(`[error] ${req.method} ${req.path} failed:`, err?.message || err);
  }
  if (res.headersSent) {
    // Too late for a status: let Express close the connection.
    return next(err);
  }
  if (clientError) {
    return res.status(status).json({ message: STATUS_CODES[status] || 'Bad request' });
  }
  return res.status(500).json({ message: 'Internal server error' });
}

/**
 * Process-level net (D2): a stray rejection (e.g. background work after a response) is logged and the
 * process keeps serving; an uncaught exception leaves the process in an unknown state, so it is logged
 * and the process exits (Passenger starts a new one). Call once, from server.js.
 */
export function installProcessHandlers(proc = process, { exit = (code) => proc.exit(code) } = {}) {
  proc.on('unhandledRejection', (reason) => {
    console.error('[process] unhandled rejection:', reason?.message || reason);
  });
  proc.on('uncaughtException', (err) => {
    console.error('[process] uncaught exception, exiting:', err?.message || err);
    exit(1);
  });
}
