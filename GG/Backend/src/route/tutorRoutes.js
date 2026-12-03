import express from 'express';
import { wrapAsyncRouter } from '../middleware/asyncErrors.js';
import {
  createSession,
  deleteSession,
  endSession,
  getScenarios,
  getSession,
  getSessions,
  getVocabulary,
  patchSession,
  postMessage,
} from '../controller/tutorController.js';

// AI Tutor API, mounted at /api/tutor (api.md → "New endpoints — AI Tutor").
// app.js already applies requireAuth to /api and the origin (CSRF) check to every write.
const router = wrapAsyncRouter(express.Router());

router.get('/scenarios', getScenarios);
router.get('/vocabulary', getVocabulary);
router.get('/sessions', getSessions);
router.post('/sessions', createSession);
router.get('/sessions/:id', getSession);
router.patch('/sessions/:id', patchSession);
router.delete('/sessions/:id', deleteSession);
router.post('/sessions/:id/messages', postMessage);
router.post('/sessions/:id/end', endSession);

export default router;
