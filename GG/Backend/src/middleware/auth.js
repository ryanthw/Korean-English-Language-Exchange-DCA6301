// Session-based authentication and identity guards (tasks/001-session-auth.md, docs/security.md).

/** /api routes reachable without a session (`/api/health` and `/api/db-health` are answered before this runs). */
export const PUBLIC_API_ROUTES = [
  'POST /api/login',
  'POST /api/logout',
  'POST /api/v1/register',
  'GET /api/auth/me',
];

const unauthenticated = (res) =>
  res.status(401).json({ code: 'UNAUTHENTICATED', message: 'Please log in to continue.' });

const forbidden = (res, message) =>
  res.status(403).json({ code: 'FORBIDDEN', message });

// Express matches paths case-insensitively and ignores a trailing slash, so compare the same way.
const routeKey = (req) => {
  const pathname = req.originalUrl.split('?')[0].replace(/\/+$/, '') || '/';
  return `${req.method} ${pathname.toLowerCase()}`;
};
const publicRouteKeys = new Set(PUBLIC_API_ROUTES.map((r) => r.toLowerCase()));

/** Sets `req.user = { id }` from the session, or answers 401. */
export function requireAuth(req, res, next) {
  const userId = Number(req.session?.userId);
  if (!Number.isInteger(userId) || userId <= 0) return unauthenticated(res);
  req.user = { id: userId };
  return next();
}

/** `requireAuth` for everything under /api except PUBLIC_API_ROUTES. */
export function requireAuthExceptPublic(req, res, next) {
  if (publicRouteKeys.has(routeKey(req).toLowerCase())) return next();
  return requireAuth(req, res, next);
}

const readLocation = (req, location) => {
  const [source, key] = location.split('.');
  return req[source]?.[key];
};

const isAbsent = (value) => value === undefined || value === null || value === '';

/**
 * Route guard: each listed location (e.g. 'params.userId', 'body.senderId') that is present
 * must equal the session user, otherwise 403. Absent values are left to the handler.
 * On multipart routes, place it after multer (req.body is empty before that).
 */
export function self(...locations) {
  return (req, res, next) => {
    if (!req.user) return unauthenticated(res);
    for (const location of locations) {
      const value = readLocation(req, location);
      if (isAbsent(value)) continue;
      if (Number(value) !== req.user.id) {
        return forbidden(res, 'You can only do this for your own account.');
      }
    }
    return next();
  };
}

/**
 * Route guard for two-party requests where the caller may be either side (e.g. a meeting's
 * user1_id or user2_id): at least one present location must equal the session user, otherwise 403.
 * If none are present the request is left to the handler, as with self(). That is only safe on
 * routes whose handler rejects a request missing those fields (deleteMeeting and removeTrueFriend
 * answer 400); check that before using selfAny on another route.
 */
export function selfAny(...locations) {
  return (req, res, next) => {
    if (!req.user) return unauthenticated(res);
    const values = locations.map((location) => readLocation(req, location)).filter((v) => !isAbsent(v));
    if (values.length > 0 && !values.some((value) => Number(value) === req.user.id)) {
      return forbidden(res, 'You can only do this for your own account.');
    }
    return next();
  };
}

/** Catalog/admin endpoints: 403 in production until an admin role exists (team decision 2026-10-11). */
export function devOnly(req, res, next) {
  if (process.env.NODE_ENV === 'production') {
    return forbidden(res, 'This endpoint is disabled in production.');
  }
  return next();
}
