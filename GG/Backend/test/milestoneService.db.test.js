// DB tests for milestoneService (task 015): getAllBadgesWithProgress's existing output (AC4)
// and its query count, and getDashboardMilestones (AC3). Task 037: friends_count counts accepted
// FriendRequest rows, as social.friends does. Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('milestoneService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let svc;
  const users = {};
  const created = { legacyFriends: [], friendRequests: [], quests: [] };
  // What the seeded user's stats are, per criteriaType (getUserStat's sources).
  const STATS = {
    games_played: 7,
    term_matching_played: 3,
    grammar_quiz_played: 0,
    pronunciation_played: 12,
    perfect_score: 1,
    level_reached: 6,
    friends_count: 2, // accepted FriendRequest rows (task 037)
    quests_completed: 1,
  };
  const earnedAt = {
    'First Steps': new Date('2026-09-01T10:00:00Z'),
    'Getting Started': new Date('2026-10-01T10:00:00Z'),
    'Voice Starter': new Date('2026-10-20T10:00:00Z'),
    'Level 2': new Date('2026-08-15T10:00:00Z'),
  };

  const createUser = async (label, fields = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: `Ms${label}`,
      lastName: 'Milestones',
      ...fields,
    });
    // FriendsModel's FKs point at UserProfile, so every user has a profile row.
    await db.sequelize.query(
      'INSERT INTO UserProfile (id, profession, default_time_zone, createdAt, updatedAt) VALUES (?, ?, ?, NOW(), NOW())',
      { replacements: [user.id, 'Student', 'America/New_York'] }
    );
    users[label] = user;
    return user;
  };

  /** A FriendRequest from `from` to `to`, stored as the app stores it (sorted pair). */
  const friendRequest = async (from, to, status) => {
    created.friendRequests.push(await db.FriendRequest.create({
      requesterId: from.id, recipientId: to.id,
      pairUser1Id: Math.min(from.id, to.id), pairUser2Id: Math.max(from.id, to.id), status,
    }));
  };

  /** A legacy FriendsModel row: composite key, no id or timestamps, so raw SQL. */
  const legacyFriend = async (a, b) => {
    const [x, y] = [Math.min(a.id, b.id), Math.max(a.id, b.id)];
    await db.sequelize.query("INSERT INTO FriendsModel (user1_ID, user2_ID, status) VALUES (?, ?, 'accepted')", {
      replacements: [x, y],
    });
    created.legacyFriends.push([x, y]);
  };

  /** Active badges in the order getAllBadgesWithProgress reads them. */
  const activeBadges = () => db.Badge.findAll({ where: { isActive: true }, order: [['category'], ['criteriaValue']] });

  /** Counts the SQL statements `fn` sends. */
  const countQueries = async (fn) => {
    const original = db.sequelize.options.logging;
    let n = 0;
    db.sequelize.options.logging = () => { n += 1; };
    try {
      await fn();
    } finally {
      db.sequelize.options.logging = original;
    }
    return n;
  };

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    svc = await import('../src/Service/milestoneService.js');
    // The server does this on start; a freshly imported DB may not have run it yet.
    await svc.syncBadgeDefinitions();

    const GAME_STATS = ['games_played', 'term_matching_played', 'grammar_quiz_played', 'pronunciation_played', 'perfect_score'];
    const gameStats = Object.fromEntries(GAME_STATS.map((k) => [k, STATS[k]]));
    await createUser('seeded', { level: STATS.level_reached, gameStats: JSON.stringify(gameStats) });
    await createUser('newbie');
    await createUser('friendA');
    await createUser('friendB');

    // One friend each way round: the user is requester of one and recipient of the other.
    await friendRequest(users.seeded, users.friendA, 'accepted');
    await friendRequest(users.friendB, users.seeded, 'accepted');
    const quest = await db.Quest.create({
      title: `test-quest-${crypto.randomUUID()}`, description: 'milestone test', type: 'individual',
      goal: 1, xpReward: 0, resetType: 'permanent', isActive: false,
    });
    created.quests.push(quest);
    await db.UserQuestProgress.create({ userId: users.seeded.id, questId: quest.id, progress: 1, completed: true });

    const byName = new Map((await db.Badge.findAll()).map((b) => [b.name, b]));
    for (const [name, at] of Object.entries(earnedAt)) {
      await db.UserBadge.create({ userId: users.seeded.id, badgeId: byName.get(name).id, earnedAt: at });
    }
  });

  after(async () => {
    if (!db) return;
    const ids = Object.values(users).map((u) => u.id);
    await db.UserBadge.destroy({ where: { userId: ids } });
    if (created.friendRequests.length) {
      await db.FriendRequest.destroy({ where: { id: created.friendRequests.map((r) => r.id) } });
    }
    for (const [a, b] of created.legacyFriends) {
      await db.sequelize.query('DELETE FROM FriendsModel WHERE user1_ID = ? AND user2_ID = ?', { replacements: [a, b] });
    }
    if (created.quests.length) {
      await db.UserQuestProgress.destroy({ where: { questId: created.quests.map((q) => q.id) } });
      await db.Quest.destroy({ where: { id: created.quests.map((q) => q.id) } });
    }
    if (ids.length) {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [ids] });
      await db.UserAccount.destroy({ where: { id: ids } });
    }
    await db.sequelize.close();
  });

  describe('getAllBadgesWithProgress (existing behaviour, AC4)', () => {
    test('returns every active badge, in badge order, with progress capped at the goal', async () => {
      const badges = await activeBadges();
      assert.ok(badges.length > 0, 'expected active badges');
      const result = await svc.getAllBadgesWithProgress(users.seeded.id);

      assert.deepEqual(result.map((b) => b.id), badges.map((b) => b.id));
      const expected = badges.map((badge) => ({
        id: badge.id,
        name: badge.name,
        description: badge.description,
        icon: badge.icon,
        tier: badge.tier,
        category: badge.category,
        criteriaType: badge.criteriaType,
        criteriaValue: badge.criteriaValue,
        currentProgress: Math.min(STATS[badge.criteriaType] ?? 0, badge.criteriaValue),
        earned: badge.name in earnedAt,
        earnedAt: earnedAt[badge.name] ?? null,
      }));
      assert.deepEqual(result, expected);
    });

    test('a user with no stats, friends, quests or badges: level 1, everything else 0', async () => {
      const result = await svc.getAllBadgesWithProgress(users.newbie.id);
      for (const b of result) {
        assert.equal(b.currentProgress, b.criteriaType === 'level_reached' ? Math.min(1, b.criteriaValue) : 0, b.name);
        assert.equal(b.earned, false);
        assert.equal(b.earnedAt, null);
      }
    });

    test('loads the account once and runs one query per other criteriaType (task 036)', async () => {
      const badges = await activeBadges();
      const ACCOUNT_TYPES = new Set(['games_played', 'term_matching_played', 'grammar_quiz_played', 'pronunciation_played', 'perfect_score', 'level_reached']);
      const types = [...new Set(badges.map((b) => b.criteriaType))];
      const accountLoads = types.some((t) => ACCOUNT_TYPES.has(t)) ? 1 : 0;
      const otherTypes = types.filter((t) => !ACCOUNT_TYPES.has(t)).length;
      // 2 = the active badges and the user's earned badges. Today: 2 + 1 + 2 (friends, quests) = 5.
      const expected = 2 + accountLoads + otherTypes;
      const n = await countQueries(() => svc.getAllBadgesWithProgress(users.seeded.id));
      assert.equal(n, expected, `expected ${expected} queries, got ${n}`);
    });
  });

  describe('getDashboardMilestones (AC3)', () => {
    test('seeded user: the 3 newest earned badges, then the 2 unearned badges closest to done', async () => {
      const { recent, next } = await svc.getDashboardMilestones(users.seeded.id);
      // 4 earned; Level 2 (Aug) is the oldest, so it drops off.
      assert.deepEqual(recent.map((b) => b.name), ['Voice Starter', 'Getting Started', 'First Steps']);
      assert.equal(recent[0].earnedAt, '2026-10-20T10:00:00.000Z');
      assert.deepEqual(Object.keys(recent[0]).sort(), ['badgeId', 'earnedAt', 'icon', 'name', 'tier']);

      // Met but not awarded yet (Vocab Starter, Perfect Round, Social Butterfly, Quest Beginner,
      // Level 5 at 6/5, Pronunciation Pro at 10/10) are left out (D7). Of the rest, Level 10 (6/10)
      // and Vocab Builder (3/10) are closest to done.
      assert.deepEqual(next.map((b) => [b.name, b.progress, b.goal]), [['Level 10', 6, 10], ['Vocab Builder', 3, 10]]);
      assert.deepEqual(Object.keys(next[0]).sort(), ['badgeId', 'goal', 'icon', 'name', 'progress', 'tier']);
    });

    test('brand-new user: no recent, next = Level 2 (1/2) and Level 5 (1/5) (D2)', async () => {
      const { recent, next } = await svc.getDashboardMilestones(users.newbie.id);
      assert.deepEqual(recent, []);
      assert.deepEqual(next.map((b) => [b.name, b.progress, b.goal]), [['Level 2', 1, 2], ['Level 5', 1, 5]]);
    });

    test("one user's badges never appear in another's", async () => {
      const { recent } = await svc.getDashboardMilestones(users.friendA.id);
      assert.deepEqual(recent, []);
    });
  });
  describe('friends_count counts accepted FriendRequest rows (task 037, D6KELE-55)', () => {
    const friendsBadges = async (userId) =>
      (await svc.getAllBadgesWithProgress(userId)).filter((b) => b.criteriaType === 'friends_count');

    before(async () => {
      const me = await createUser('counted');
      for (const label of ['asked', 'askedMe', 'pending', 'rejected', 'cancelled', 'removed', 'legacyOnly']) {
        await createUser(label);
      }
      await friendRequest(me, users.asked, 'accepted');
      await friendRequest(users.askedMe, me, 'accepted');
      await friendRequest(me, users.pending, 'pending');
      await friendRequest(users.rejected, me, 'rejected');
      await friendRequest(me, users.cancelled, 'cancelled');
      await friendRequest(users.removed, me, 'removed');
      // A legacy friendship with no FriendRequest behind it (AC2).
      await legacyFriend(me, users.legacyOnly);

      // Earned "Social Butterfly" earlier (e.g. from a legacy row) but has no accepted request (D1).
      const keeper = await createUser('keeper');
      await legacyFriend(keeper, users.legacyOnly);
      const butterfly = await db.Badge.findOne({ where: { name: 'Social Butterfly' } });
      await db.UserBadge.create({ userId: keeper.id, badgeId: butterfly.id, earnedAt: new Date('2026-09-01T10:00:00Z') });
    });

    test('progress matches social.friends: accepted either way round only (AC1, AC2)', async () => {
      const { getSocialStats } = await import('../src/Service/socialStatsService.js');
      const { friends } = await getSocialStats(users.counted.id);
      assert.equal(friends, 2);
      const badges = await friendsBadges(users.counted.id);
      assert.deepEqual(badges.map((b) => b.name).sort(), ['Popular', 'Social Butterfly']);
      for (const b of badges) assert.equal(b.currentProgress, Math.min(friends, b.criteriaValue), b.name);
    });

    test('a badge already earned stays earned when the count is lower (D1, AC3)', async () => {
      const butterfly = (await friendsBadges(users.keeper.id)).find((b) => b.name === 'Social Butterfly');
      assert.equal(butterfly.earned, true);
      assert.equal(butterfly.currentProgress, 0);
    });
  });
});
