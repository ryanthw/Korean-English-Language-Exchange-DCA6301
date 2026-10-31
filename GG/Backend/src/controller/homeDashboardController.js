// Home Dashboard endpoints (home-dashboard.md → Integration contract → Endpoints).
// Identity comes from req.user.id (set by requireAuth for all of /api).
import { dismissRecommendation as dismiss } from '../Service/recommendationService.js';
import { getSummary } from '../Service/dashboardService.js';
import { markRead, parseReadIds, READ_IDS_MAX } from '../Service/activityFeedService.js';

/** GET /api/dashboard/summary?range=7d|30d|all → 200 DashboardSummary (any other range → 30d). */
export async function getDashboardSummary(req, res) {
  try {
    const summary = await getSummary(req.user.id, { range: req.query.range });
    res.set('Cache-Control', 'no-store'); // private, per-user data
    return res.status(200).json(summary);
  } catch (err) {
    console.error('[dashboard] summary failed:', err?.message || err);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

/** POST /api/dashboard/recommendations/:key/dismiss → 204; 400 for a key that isn't a recommendation key. */
export async function dismissRecommendation(req, res) {
  try {
    const until = await dismiss(req.user.id, req.params.key);
    if (!until) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Unknown recommendation key.' });
    }
    return res.status(204).end();
  } catch (err) {
    console.error('[dashboard] dismiss failed:', err?.message || err);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

/** POST /api/dashboard/activity/read { ids } → 204. Ids that aren't the caller's are ignored. */
export async function markActivityRead(req, res) {
  try {
    const ids = parseReadIds(req.body);
    if (!ids) {
      return res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: `ids must be an array of 1–${READ_IDS_MAX} positive integers.`,
      });
    }
    await markRead(req.user.id, ids);
    return res.status(204).end();
  } catch (err) {
    console.error('[dashboard] activity read failed:', err?.message || err);
    return res.status(500).json({ message: 'Internal server error' });
  }
}
