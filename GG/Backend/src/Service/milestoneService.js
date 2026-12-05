import db from '../models/index.js';
import { recordEvent } from './activityFeedService.js';
import { countFriends } from './friendQueries.js';

const BADGE_DEFINITIONS = [
  // -- Games category --
  { name: 'First Steps', description: 'Complete your first game', icon: '👣', category: 'games', tier: 'bronze', criteriaType: 'games_played', criteriaValue: 1 },
  { name: 'Getting Started', description: 'Complete 5 games', icon: '🎮', category: 'games', tier: 'bronze', criteriaType: 'games_played', criteriaValue: 5 },
  { name: 'Game Enthusiast', description: 'Complete 25 games', icon: '🕹️', category: 'games', tier: 'silver', criteriaType: 'games_played', criteriaValue: 25 },
  { name: 'Game Master', description: 'Complete 100 games', icon: '🏆', category: 'games', tier: 'gold', criteriaType: 'games_played', criteriaValue: 100 },
  { name: 'Legendary Player', description: 'Complete 500 games', icon: '👑', category: 'games', tier: 'platinum', criteriaType: 'games_played', criteriaValue: 500 },

  // -- Learning category --
  { name: 'Vocab Starter', description: 'Complete 1 Term Matching game', icon: '📖', category: 'learning', tier: 'bronze', criteriaType: 'term_matching_played', criteriaValue: 1 },
  { name: 'Vocab Builder', description: 'Complete 10 Term Matching games', icon: '📚', category: 'learning', tier: 'silver', criteriaType: 'term_matching_played', criteriaValue: 10 },
  { name: 'Grammar Rookie', description: 'Complete 1 Grammar Quiz', icon: '✏️', category: 'learning', tier: 'bronze', criteriaType: 'grammar_quiz_played', criteriaValue: 1 },
  { name: 'Grammar Guru', description: 'Complete 10 Grammar Quizzes', icon: '🎓', category: 'learning', tier: 'silver', criteriaType: 'grammar_quiz_played', criteriaValue: 10 },
  { name: 'Voice Starter', description: 'Complete 1 Pronunciation Drill', icon: '🎤', category: 'learning', tier: 'bronze', criteriaType: 'pronunciation_played', criteriaValue: 1 },
  { name: 'Pronunciation Pro', description: 'Complete 10 Pronunciation Drills', icon: '🗣️', category: 'learning', tier: 'silver', criteriaType: 'pronunciation_played', criteriaValue: 10 },

  // -- Score milestones --
  { name: 'Perfect Round', description: 'Score 100% on any game', icon: '💯', category: 'games', tier: 'silver', criteriaType: 'perfect_score', criteriaValue: 1 },
  { name: 'Perfectionist', description: 'Score 100% on 10 games', icon: '⭐', category: 'games', tier: 'gold', criteriaType: 'perfect_score', criteriaValue: 10 },

  // -- Level category --
  { name: 'Level 2', description: 'Reach level 2', icon: '🌱', category: 'level', tier: 'bronze', criteriaType: 'level_reached', criteriaValue: 2 },
  { name: 'Level 5', description: 'Reach level 5', icon: '🌿', category: 'level', tier: 'bronze', criteriaType: 'level_reached', criteriaValue: 5 },
  { name: 'Level 10', description: 'Reach level 10', icon: '🌳', category: 'level', tier: 'silver', criteriaType: 'level_reached', criteriaValue: 10 },
  { name: 'Level 25', description: 'Reach level 25', icon: '🔥', category: 'level', tier: 'gold', criteriaType: 'level_reached', criteriaValue: 25 },
  { name: 'Level 50', description: 'Reach level 50', icon: '💎', category: 'level', tier: 'platinum', criteriaType: 'level_reached', criteriaValue: 50 },

  // -- Social category --
  { name: 'Social Butterfly', description: 'Add your first friend', icon: '🦋', category: 'social', tier: 'bronze', criteriaType: 'friends_count', criteriaValue: 1 },
  { name: 'Popular', description: 'Have 10 friends', icon: '🤝', category: 'social', tier: 'silver', criteriaType: 'friends_count', criteriaValue: 10 },

  // -- Quest category --
  { name: 'Quest Beginner', description: 'Complete your first quest', icon: '📋', category: 'learning', tier: 'bronze', criteriaType: 'quests_completed', criteriaValue: 1 },
  { name: 'Quest Hunter', description: 'Complete 10 quests', icon: '🗺️', category: 'learning', tier: 'silver', criteriaType: 'quests_completed', criteriaValue: 10 },
  { name: 'Quest Legend', description: 'Complete 50 quests', icon: '🏅', category: 'learning', tier: 'gold', criteriaType: 'quests_completed', criteriaValue: 50 },
];

export async function syncBadgeDefinitions() {
  for (const def of BADGE_DEFINITIONS) {
    await db.Badge.findOrCreate({
      where: { name: def.name },
      defaults: def,
    });
  }
}

// Criteria types read from the UserAccount row (gameStats, level).
const ACCOUNT_CRITERIA = new Set([
  'games_played',
  'term_matching_played',
  'grammar_quiz_played',
  'pronunciation_played',
  'perfect_score',
  'level_reached',
]);

/** A badge stat read from a UserAccount row; no account (no such user) → 0 (task 036). */
export function statFromAccount(account, criteriaType) {
  if (!account) return 0;
  if (criteriaType === 'level_reached') return account.level || 1;
  const stats = account.gameStats ? (typeof account.gameStats === 'string' ? JSON.parse(account.gameStats) : account.gameStats) : {};
  return stats[criteriaType] || 0;
}

/** `loadAccount` lets a caller share one account load across criteria types (task 036). */
async function getUserStat(userId, criteriaType, loadAccount = () => db.UserAccount.findByPk(userId)) {
  try {
    if (ACCOUNT_CRITERIA.has(criteriaType)) return statFromAccount(await loadAccount(), criteriaType);

    switch (criteriaType) {
      case 'friends_count':
        // Accepted FriendRequest rows, as the dashboard's social.friends (task 037, not FriendsModel).
        return await countFriends(userId);

      case 'quests_completed': {
        if (!db.UserQuestProgress) return 0;
        return await db.UserQuestProgress.count({ where: { userId, completed: true } });
      }

      default:
        return 0;
    }
  } catch (err) {
    console.warn(`getUserStat(${criteriaType}) failed:`, err.message);
    return 0;
  }
}

/**
 * Awards every active badge whose goal the user meets and hasn't earned yet. `criteriaTypes`
 * limits the check to those badge kinds (accepting a friend request only checks friends badges,
 * task 037 review).
 */
export async function checkAndAwardBadges(userId, { criteriaTypes } = {}) {
  const where = { isActive: true };
  if (criteriaTypes) where.criteriaType = criteriaTypes;
  const badges = await db.Badge.findAll({ where });
  const existingUserBadges = await db.UserBadge.findAll({ where: { userId } });
  const earnedBadgeIds = new Set(existingUserBadges.map(ub => ub.badgeId));

  const newlyEarned = [];

  for (const badge of badges) {
    if (earnedBadgeIds.has(badge.id)) continue;

    const stat = await getUserStat(userId, badge.criteriaType);
    if (stat >= badge.criteriaValue) {
      try {
        await db.UserBadge.create({
          userId,
          badgeId: badge.id,
          earnedAt: new Date(),
        });
        // Avoid duplicate toast entries if this function runs again quickly.
        earnedBadgeIds.add(badge.id);
        // Activity feed (task 022): a system event (no actor). Never throws.
        await recordEvent({
          recipientId: userId,
          actorId: null,
          eventType: 'badge_earned',
          entityType: 'badge',
          entityId: badge.id,
          previewText: badge.name,
        });
        newlyEarned.push({
          id: badge.id,
          name: badge.name,
          description: badge.description,
          icon: badge.icon,
          tier: badge.tier,
          category: badge.category,
        });
      } catch (err) {
        // Likely a unique constraint race (already earned). Ignore safely.
        console.warn('checkAndAwardBadges create skipped:', err.message);
        earnedBadgeIds.add(badge.id);
      }
    }
  }

  return newlyEarned;
}

/**
 * Runs `award` for each user at once, for actions whose main write must not fail because of
 * badges. Errors are logged with their stack, never thrown. `award` is injectable for tests.
 * Returns a Map of userId (number) → the badges `award` returned for that user, or [] when it
 * threw or returned nothing (task 071).
 */
export async function awardBadgesSafely(userIds, award = checkAndAwardBadges) {
  const results = await Promise.all(
    userIds.map(async (userId) => {
      try {
        const badges = await award(userId);
        return [Number(userId), Array.isArray(badges) ? badges : []];
      } catch (err) {
        console.warn(`awardBadgesSafely(${userId}) failed:`, err);
        return [Number(userId), []];
      }
    })
  );
  return new Map(results);
}

/**
 * After a friend request is accepted: awards only the friends badges, to both users (task 037,
 * D3 and review). Other met badges keep waiting for their own trigger, such as a game. Never
 * throws. Returns each user's new badges, as `awardBadgesSafely` does (task 071).
 */
export function awardFriendsBadges(userIds) {
  return awardBadgesSafely(userIds, (userId) =>
    checkAndAwardBadges(userId, { criteriaTypes: ['friends_count'] })
  );
}

export async function incrementGameStat(userId, statKey, amount = 1) {
  const user = await db.UserAccount.findByPk(userId);
  if (!user) return;

  const stats = user.gameStats ? (typeof user.gameStats === 'string' ? JSON.parse(user.gameStats) : user.gameStats) : {};
  stats[statKey] = (stats[statKey] || 0) + amount;
  stats['games_played'] = (stats['games_played'] || 0) + (statKey !== 'games_played' && statKey !== 'perfect_score' ? amount : 0);

  await user.update({ gameStats: JSON.stringify(stats) });
}

export async function getUserBadges(userId) {
  const userBadges = await db.UserBadge.findAll({
    where: { userId },
    include: [{ model: db.Badge, as: 'badge' }],
    order: [['earnedAt', 'DESC']],
  });

  return userBadges.map(ub => ({
    id: ub.badge.id,
    name: ub.badge.name,
    description: ub.badge.description,
    icon: ub.badge.icon,
    tier: ub.badge.tier,
    category: ub.badge.category,
    earnedAt: ub.earnedAt,
  }));
}

export async function getAllBadgesWithProgress(userId) {
  const badges = await db.Badge.findAll({ where: { isActive: true }, order: [['category'], ['criteriaValue']] });
  const userBadges = await db.UserBadge.findAll({ where: { userId } });
  const earnedSet = new Set(userBadges.map(ub => ub.badgeId));
  // Badges share criteria types (5 use games_played…), so look each stat up once per call.
  const stats = new Map();
  // Six of those types read the same UserAccount row: load it once, on first use (task 036).
  let account;
  const loadAccount = () => (account ??= db.UserAccount.findByPk(userId));

  const result = [];
  for (const badge of badges) {
    if (!stats.has(badge.criteriaType)) stats.set(badge.criteriaType, await getUserStat(userId, badge.criteriaType, loadAccount));
    const stat = stats.get(badge.criteriaType);
    result.push({
      id: badge.id,
      name: badge.name,
      description: badge.description,
      icon: badge.icon,
      tier: badge.tier,
      category: badge.category,
      criteriaType: badge.criteriaType,
      criteriaValue: badge.criteriaValue,
      currentProgress: Math.min(stat, badge.criteriaValue),
      earned: earnedSet.has(badge.id),
      earnedAt: userBadges.find(ub => ub.badgeId === badge.id)?.earnedAt || null,
    });
  }

  return result;
}

const RECENT_LIMIT = 3;
const NEXT_LIMIT = 2;

/**
 * The dashboard's `milestones` section (features/home-dashboard.md → Milestones) from
 * getAllBadgesWithProgress's output. `recent`: earned, newest first. `next`: not earned and
 * goal not yet met, closest to done (progress / goal) first, then the easier goal, then the
 * lower id (task 015, D3). A met but unawarded badge (badges are awarded only after a game, and
 * friends badges also on an accepted friend request, task 037) would read "1/1" as the next goal,
 * so it's left out until it's awarded (task 015, D7).
 */
export function shapeDashboardMilestones(badges) {
  const recent = badges
    .filter(b => b.earned && b.earnedAt)
    .sort((a, b) => new Date(b.earnedAt) - new Date(a.earnedAt) || b.id - a.id)
    .slice(0, RECENT_LIMIT)
    .map(b => ({
      badgeId: b.id,
      name: b.name,
      icon: b.icon ?? null,
      tier: b.tier,
      earnedAt: new Date(b.earnedAt).toISOString(),
    }));

  const ratio = b => b.currentProgress / b.criteriaValue;
  const next = badges
    .filter(b => !b.earned && b.criteriaValue > 0 && b.currentProgress < b.criteriaValue)
    .sort((a, b) => ratio(b) - ratio(a) || a.criteriaValue - b.criteriaValue || a.id - b.id)
    .slice(0, NEXT_LIMIT)
    .map(b => ({
      badgeId: b.id,
      name: b.name,
      icon: b.icon ?? null,
      tier: b.tier,
      progress: b.currentProgress,
      goal: b.criteriaValue,
    }));

  return { recent, next };
}

/** `milestones` block of the dashboard summary (D6KELE-44). */
export async function getDashboardMilestones(userId) {
  return shapeDashboardMilestones(await getAllBadgesWithProgress(userId));
}
