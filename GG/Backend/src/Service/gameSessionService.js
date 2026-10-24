// Saves the Games page's solo results as GameSession rows (task 003, D2).
// POST /api/games/submit used to update XP only, so dashboard progress,
// badges and history had no record of these games.
import db from '../models/index.js';

export const SOLO_GAME_TYPES = ['term-matching', 'grammar-quiz', 'pronunciation-drill'];

/**
 * Reads a Games page result, or returns null if it can't describe a finished game.
 * `score` is the number of correct answers, clamped to 0..totalQuestions so the
 * XP, the GameSession row and the daily activity row all use the same count.
 */
export function parseSoloGameResult({ gameType, score, totalQuestions }) {
  const total = Number(totalQuestions);
  const correctAnswers = Number(score);
  if (!SOLO_GAME_TYPES.includes(gameType)) return null;
  if (!Number.isInteger(total) || total <= 0 || !Number.isFinite(correctAnswers)) return null;
  return { gameType, correct: Math.min(Math.max(Math.round(correctAnswers), 0), total), total };
}

/** XP for a parsed solo result: 10 to play, 10 per correct answer, 15 for a perfect round. */
export function soloGameXp({ correct, total }) {
  return 10 + correct * 10 + (correct === total ? 15 : 0);
}

/**
 * Builds the GameSession row for a finished solo game, or returns null if the
 * input can't describe one. The row stores the correct answers as `correct` and
 * as a 0-100 `score`, the same scale as gameContentService.
 */
export function buildSoloGameSession({ userId, gameType, score, totalQuestions, xpAwarded, at = new Date() }) {
  const result = parseSoloGameResult({ gameType, score, totalQuestions });
  if (!userId || !result) return null;

  const { correct, total } = result;
  return {
    userId,
    gameType,
    score: Math.round((correct / total) * 100),
    correct,
    total,
    xpEarned: Math.max(0, Math.round(Number(xpAwarded) || 0)),
    status: 'completed',
    completedAt: new Date(at),
  };
}

/** Non-fatal, like saveGameSession in gameLogicRoutes: a failed insert never fails the submit. */
export async function saveSoloGameSession(input) {
  const row = buildSoloGameSession(input);
  if (!row) return null;
  try {
    return await db.GameSession.create(row);
  } catch (err) {
    console.error('Failed to save solo game session (non-fatal):', err.message);
    return null;
  }
}
