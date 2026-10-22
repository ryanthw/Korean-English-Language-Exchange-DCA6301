// Saves the Games page's solo results as GameSession rows (task 003, D2).
// POST /api/games/submit used to update XP only, so dashboard progress,
// badges and history had no record of these games.
import db from '../models/index.js';

export const SOLO_GAME_TYPES = ['term-matching', 'grammar-quiz', 'pronunciation-drill'];

/**
 * Builds the GameSession row for a finished solo game, or returns null if the
 * input can't describe one. `score` is the number of correct answers; the row
 * stores it as `correct` and as a 0-100 `score`, the same scale as gameContentService.
 */
export function buildSoloGameSession({ userId, gameType, score, totalQuestions, xpAwarded, at = new Date() }) {
  const total = Number(totalQuestions);
  const correctAnswers = Number(score);
  if (!userId || !SOLO_GAME_TYPES.includes(gameType)) return null;
  if (!Number.isInteger(total) || total <= 0 || !Number.isFinite(correctAnswers)) return null;

  const correct = Math.min(Math.max(Math.round(correctAnswers), 0), total);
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
