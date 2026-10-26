import express from 'express';
import { dismissRecommendation } from '../controller/homeDashboardController.js';

// Home Dashboard API, mounted at /api/dashboard (home-dashboard.md → Integration contract).
// app.js already applies requireAuth to /api and the origin (CSRF) check to every POST.
const router = express.Router();

router.post('/recommendations/:key/dismiss', dismissRecommendation);

export default router;
