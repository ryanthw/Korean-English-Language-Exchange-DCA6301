// AI Tutor endpoints (api.md → "New endpoints — AI Tutor"; tasks/026-tutor-backend.md).
// Identity comes from req.user.id (requireAuth for all of /api). The service does the work.
import { LlmError } from '../Service/llmGateway.js';
import {
  TutorError,
  deleteSession as deleteTutorSession,
  endSession as endTutorSession,
  getSession as getTutorSession,
  listScenarios,
  listSessions,
  listVocabulary,
  sendMessage as sendTutorMessage,
  startSession as startTutorSession,
  updateSession as updateTutorSession,
} from '../Service/tutorService.js';

/** Maps service and gateway errors to the api.md error body; anything else is a 500. */
export function sendTutorError(res, err, label) {
  if (err instanceof TutorError) {
    if (err.extra?.retryAfterSeconds) res.set('Retry-After', String(err.extra.retryAfterSeconds));
    return res.status(err.status).json({ message: err.message, code: err.code, ...err.extra });
  }
  if (err instanceof LlmError) {
    const body = { message: err.message, code: err.code };
    if (err.code === 'RATE_LIMITED') {
      body.retryAfterSeconds = err.retryAfterSeconds;
      body.scope = err.scope;
      res.set('Retry-After', String(err.retryAfterSeconds));
    }
    return res.status(err.status).json(body);
  }
  console.error(`[tutor] ${label} failed:`, err?.message || err);
  return res.status(500).json({ message: 'Internal server error' });
}

const handle = (label, run) => async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store'); // private, per-user data
    return await run(req, res);
  } catch (err) {
    return sendTutorError(res, err, label);
  }
};

export const getScenarios = handle('scenarios', async (req, res) => res.status(200).json(await listScenarios(req.user.id)));

export const createSession = handle('start session', async (req, res) =>
  res.status(201).json(await startTutorSession(req.user.id, req.body)));

export const getSessions = handle('list sessions', async (req, res) =>
  res.status(200).json(await listSessions(req.user.id, req.query)));

export const getSession = handle('get session', async (req, res) =>
  res.status(200).json(await getTutorSession(req.user.id, req.params.id)));

export const postMessage = handle('message', async (req, res) =>
  res.status(200).json(await sendTutorMessage(req.user.id, req.params.id, req.body)));

export const patchSession = handle('update session', async (req, res) =>
  res.status(200).json(await updateTutorSession(req.user.id, req.params.id, req.body)));

export const endSession = handle('end session', async (req, res) =>
  res.status(200).json(await endTutorSession(req.user.id, req.params.id)));

export const getVocabulary = handle('vocabulary', async (req, res) =>
  res.status(200).json(await listVocabulary(req.user.id, req.query)));

export const deleteSession = handle('delete session', async (req, res) => {
  await deleteTutorSession(req.user.id, req.params.id);
  return res.status(204).end();
});
