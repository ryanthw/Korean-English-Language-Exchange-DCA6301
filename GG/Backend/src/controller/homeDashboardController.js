// Home Dashboard endpoints (home-dashboard.md → Integration contract → Endpoints).
// Identity comes from req.user.id (set by requireAuth for all of /api). Named so it
// doesn't differ from v5's dashBoardController.js only by case.
import { dismissRecommendation as dismiss } from '../Service/recommendationService.js';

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
