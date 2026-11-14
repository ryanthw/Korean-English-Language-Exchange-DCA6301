// Per-user daily AI limit for the v5 endpoints (assistant chat, translate); task 040, api.md → AI rate limiting.
// Runs after requireAuth, before the controller calls Gemini. The counter goes up in the controller after a
// successful call (tutorLimits.recordAiOtherCall), so a failed call isn't counted.
import { checkAiAllowance, rateLimitedBody } from '../Service/tutorLimits.js';

/** @param {'tutor' | 'other'} kind @param {{ check?: typeof checkAiAllowance }} [deps] */
export function requireAiAllowance(kind, { check = checkAiAllowance } = {}) {
  return async (req, res, next) => {
    try {
      const limited = await check(req.user.id, kind);
      if (!limited) return next();
      res.set('Retry-After', String(limited.retryAfterSeconds));
      return res.status(429).json(rateLimitedBody(limited));
    } catch (err) {
      // Fail closed: if the counters can't be read, don't make an unmetered AI call.
      return next(err);
    }
  };
}
