import express from 'express';
import { dismissRecommendation, getDashboardSummary, markActivityRead } from '../controller/homeDashboardController.js';
import { wrapAsyncRouter } from '../middleware/asyncErrors.js';

// Home Dashboard API, mounted at /api/dashboard (home-dashboard.md → Integration contract).
// app.js already applies requireAuth to /api and the origin (CSRF) check to every POST.
const router = wrapAsyncRouter(express.Router());

router.get('/summary', getDashboardSummary);
router.post('/recommendations/:key/dismiss', dismissRecommendation);
router.post('/activity/read', markActivityRead);

export default router;
