import crypto from 'crypto';
import session from 'express-session';
import connectSessionSequelize from 'connect-session-sequelize';
import db from '../models/index.js';

export const SESSION_COOKIE_NAME = 'lm.sid';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days, rolling (team decision 2026-10-11)

const SequelizeStore = connectSessionSequelize(session.Store);

const PLACEHOLDER_SECRET = 'change_me_to_a_long_random_string'; // the value in .env.example
const MIN_SECRET_LENGTH = 32;

/** Throws in production when SESSION_SECRET is missing, the placeholder or too short; server.js calls this before listening. */
export function assertSessionSecretConfigured() {
  if (process.env.NODE_ENV !== 'production') return;
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error('SESSION_SECRET must be set in production (see GG/Backend/.env.example).');
  }
  if (secret === PLACEHOLDER_SECRET || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be a random string of at least ${MIN_SECRET_LENGTH} characters, not the .env.example placeholder.`);
  }
}

let devSecret;
function getSessionSecret() {
  assertSessionSecretConfigured();
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (!devSecret) {
    devSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[session] SESSION_SECRET not set; using a random dev secret (sessions end on restart).');
  }
  return devSecret;
}

/** MySQL-backed store (the `Session` table, created by migration 24create-Session). */
export function createSessionStore() {
  return new SequelizeStore({
    db: db.sequelize,
    table: 'Session',
    // Keep userId in its own column so all of a user's sessions can be deleted together.
    extendDefaultFields: (defaults, sess) => ({
      data: defaults.data,
      expires: defaults.expires,
      userId: sess.userId ?? null,
    }),
  });
}

/** `store` is injectable so tests can use express-session's MemoryStore. */
export function createSessionMiddleware({ store = createSessionStore() } = {}) {
  return session({
    name: SESSION_COOKIE_NAME,
    secret: getSessionSecret(),
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: SESSION_MAX_AGE_MS,
    },
  });
}

/** New session id (prevents session fixation), then bind it to the user. Resolves once stored. */
export function startUserSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenErr) => {
      if (regenErr) return reject(regenErr);
      req.session.userId = Number(userId);
      req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
  });
}

/** Destroys the caller's session (if any) and clears the cookie. Never rejects. */
export function endUserSession(req, res) {
  return new Promise((resolve) => {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
    if (!req.session) return resolve();
    req.session.destroy((err) => {
      if (err) console.error('[session] destroy failed:', err.message);
      resolve();
    });
  });
}
