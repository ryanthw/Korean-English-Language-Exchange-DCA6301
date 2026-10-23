// CSRF guard for cookie sessions (tasks/001-session-auth.md, docs/security.md).
// SameSite=Lax is not enough here: browsers count every *.gatech.edu site as the
// same site as ours, so a page on another GT subdomain could post as a logged-in user.

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

const isSameHost = (origin, req) => {
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
};

/**
 * Rejects state-changing requests whose Origin (or, without one, Referer) is not
 * this host or allowed by `isAllowedOrigin`. Requests with neither header come from
 * non-browser clients (curl, server-to-server calls, tests) and pass.
 */
export function requireTrustedOrigin(isAllowedOrigin) {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const originHeader = req.get('origin');
    const referer = req.get('referer');
    if (!originHeader && !referer) return next();
    // An opaque Origin ("null") or an unparseable Referer is never trusted.
    const origin = originHeader || originOf(referer);
    if (origin && origin !== 'null' && (isSameHost(origin, req) || isAllowedOrigin(origin))) {
      return next();
    }
    return res.status(403).json({ code: 'FORBIDDEN', message: 'Request origin not allowed.' });
  };
}
