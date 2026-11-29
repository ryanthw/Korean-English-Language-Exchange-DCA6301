// Individual quest progress (task 076, D6KELE-80). The one implementation behind
// POST /api/games/submit, GET /api/quests/user/:userId, POST /api/quests/user/increment and
// gameLogicRoutes' per-game submits. Pure rules first (questNeedsReset, nextQuestState), then a
// small DB layer.
import { Op } from 'sequelize';
import db from '../models/index.js';
import { addXpToLevel } from './gameConfig.js';
import { recordActivity } from './dailyActivityService.js';
import { recordQuestCompleted } from './activityFeedService.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * v5's reset rule (formerly questRoutes.js → shouldReset). Daily uses the server's local date,
 * weekly 7 × 24 h since the last reset. The dashboard's rule 8 and the team routes read this too
 * (plan D7), so change it only here.
 */
export function questNeedsReset(resetType, lastResetAt, now = new Date()) {
  if (resetType === 'permanent' || !lastResetAt) return false;
  const last = new Date(lastResetAt);
  if (resetType === 'daily') return now.toDateString() !== last.toDateString();
  if (resetType === 'weekly') return now - last >= WEEK_MS;
  return false;
}

/**
 * What one finished game does to one quest: `{ reset, skip, progress, completedNow }`.
 * `row` is the user's progress row (or null), `quest` needs `goal` and `resetType`.
 * A completed quest that doesn't reset is skipped: it never pays twice and its progress stays.
 */
export function nextQuestState(row, quest, now = new Date()) {
  const reset = Boolean(row) && questNeedsReset(quest.resetType, row.lastResetAt, now);
  const progressBefore = reset || !row ? 0 : Number(row.progress) || 0;
  const completedBefore = reset || !row ? false : Boolean(row.completed);
  if (completedBefore) return { reset, skip: true, progress: progressBefore, completedNow: false };
  const goal = Math.max(1, Number(quest.goal) || 1);
  const progress = progressBefore + 1;
  return { reset, skip: false, progress, completedNow: progress >= goal };
}

/** One quest + the user's progress, as GET /api/quests/user/:userId has always returned it. */
function questWithProgress(quest, row) {
  return {
    ...quest.toJSON(),
    userProgress: row.progress,
    completed: row.completed,
    completedAt: row.completedAt,
  };
}

/**
 * Runs `fn(transaction)` while holding a row lock on the user's account (SELECT … FOR UPDATE), so
 * two requests of the same user (two tabs, several Passenger processes) run their quest updates one
 * after the other (plan D8). The lock is held until commit, and READ COMMITTED lets the second request
 * see the first one's rows once it gets the lock. (A named lock released inside the transaction let
 * the second request in before the first had committed: CI, 2026-11-27.)
 */
async function withUserQuestLock(userId, fn) {
  const { Transaction } = db.Sequelize;
  return db.sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async (transaction) => {
    await db.UserAccount.findByPk(userId, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
    return fn(transaction);
  });
}

/**
 * The user's progress row for a quest, created if missing. Returns null when the quest was deleted
 * after this request listed it (the dev-only DELETE /api/quests/:id, or a test file cleaning up its
 * quests in parallel): the insert then fails its foreign key, and the caller skips that quest instead
 * of failing the whole request. MySQL rolls back only the failed statement, so the transaction goes on.
 */
async function findOrCreateProgress(userId, questId, now, transaction) {
  try {
    const [row] = await db.UserQuestProgress.findOrCreate({
      where: { userId, questId },
      defaults: { progress: 0, completed: false, lastResetAt: now },
      transaction,
    });
    return row;
  } catch (err) {
    if (err instanceof db.Sequelize.ForeignKeyConstraintError) return null;
    throw err;
  }
}

async function resetProgress(row, now, transaction) {
  await row.update({ progress: 0, completed: false, completedAt: null, lastResetAt: now }, { transaction });
}

/**
 * GET /api/quests/user/:userId: every active individual quest with the user's progress.
 * Creates missing progress rows and applies daily/weekly resets on read, as v5 did.
 */
export async function listUserQuests(userId, { now = new Date() } = {}) {
  const quests = await db.Quest.findAll({ where: { isActive: true, type: 'individual' }, order: [['id', 'ASC']] });
  return withUserQuestLock(userId, async (transaction) => {
    const out = [];
    for (const quest of quests) {
      const row = await findOrCreateProgress(userId, quest.id, now, transaction);
      if (!row) continue; // deleted since the list was read
      if (questNeedsReset(quest.resetType, row.lastResetAt, now)) await resetProgress(row, now, transaction);
      out.push(questWithProgress(quest, row));
    }
    return out;
  });
}

/**
 * One finished game of `gameType`: advances every active individual quest for that game type and
 * every "any game" quest (gameType NULL) once. A quest that reaches its goal is claimed with a
 * conditional UPDATE and pays its XP, a UserDailyActivity XP entry and a `quest_completed` event
 * exactly once.
 *
 * Returns `{ quests, xpAwarded, account }`: the quests this game touched (completed ones it skipped
 * are left out), the quest XP paid, and the account's `{ xp, level, leveledUp }` after paying
 * (null when nothing was paid).
 */
export async function advanceIndividualQuests(userId, gameType, { now = new Date() } = {}) {
  if (!userId || !gameType) return { quests: [], xpAwarded: 0, account: null };
  const quests = await db.Quest.findAll({
    where: { isActive: true, type: 'individual', gameType: { [Op.or]: [gameType, null] } },
    order: [['id', 'ASC']],
  });
  if (quests.length === 0) return { quests: [], xpAwarded: 0, account: null };

  const completedQuests = [];
  const result = await withUserQuestLock(userId, async (transaction) => {
    const touched = [];
    let xpAwarded = 0;
    for (const quest of quests) {
      const row = await findOrCreateProgress(userId, quest.id, now, transaction);
      if (!row) continue; // deleted since the list was read
      const next = nextQuestState(row, quest, now);
      if (next.reset) await resetProgress(row, now, transaction);
      if (next.skip) continue;

      await row.update({ progress: next.progress }, { transaction });
      let justCompleted = false;
      if (next.completedNow) {
        const [claimed] = await db.UserQuestProgress.update(
          { completed: true, completedAt: now },
          { where: { id: row.id, completed: false }, transaction }
        );
        justCompleted = claimed === 1;
      }
      if (justCompleted) {
        xpAwarded += Number(quest.xpReward) || 0;
        completedQuests.push(quest);
      }
      touched.push({
        questId: quest.id,
        title: quest.title,
        gameType: quest.gameType,
        progress: next.progress,
        goal: quest.goal,
        xpReward: quest.xpReward,
        completed: next.completedNow,
        justCompleted,
      });
    }

    let account = null;
    if (xpAwarded > 0) {
      const user = await db.UserAccount.findByPk(userId, { transaction });
      if (user) {
        account = addXpToLevel(user.xp, user.level, xpAwarded);
        await user.update({ xp: account.xp, level: account.level }, { transaction });
        await recordActivity(userId, { xpEarned: xpAwarded }, { transaction, at: now });
      }
    }
    return { quests: touched, xpAwarded, account };
  });

  // Activity feed after commit: recordQuestCompleted never throws (task 022).
  for (const quest of completedQuests) await recordQuestCompleted(userId, quest);
  return result;
}
