import express from 'express';
import {
  createSession,
  deleteSession,
  getScenarios,
  getSession,
  getSessions,
  patchSession,
  postMessage,
} from '../controller/tutorController.js';

// AI Tutor API, mounted at /api/tutor (api.md → "New endpoints — AI Tutor").
// app.js already applies requireAuth to /api and the origin (CSRF) check to every write.
// POST /sessions/:id/end and GET /vocabulary arrive with D6KELE-32.
const router = express.Router();

router.get('/scenarios', getScenarios);
router.get('/sessions', getSessions);
router.post('/sessions', createSession);
router.get('/sessions/:id', getSession);
router.patch('/sessions/:id', patchSession);
router.delete('/sessions/:id', deleteSession);
router.post('/sessions/:id/messages', postMessage);

export default router;
