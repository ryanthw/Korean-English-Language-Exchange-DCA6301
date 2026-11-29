// DB tests for questService (task 076, D6KELE-80). Each quest here uses its own random gameType,
// so no other test file's games match it (D6KELE-56). Seeded "any game" quests (gameType NULL,
// e.g. Daily Player) still match these users, so XP checks use what the service reports paying.
// Runs only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('questService', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let advanceIndividualQuests;
  let listUserQuests;
  let addXpToLevel;
  const users = [];
  const quests = [];

  const marker = () => `test-${crypto.randomUUID().slice(0, 8)}`;

  const createUser = async (fields = {}) => {
    const user = await db.UserAccount.create({
      email: `test+${crypto.randomUUID()}@example.com`,
      firstName: 'Quest',
      lastName: 'Service',
      ...fields,
    });
    users.push(user);
    return user;
  };

  const createQuest = async (fields) => {
    const quest = await db.Quest.create({
      title: `Test quest ${crypto.randomUUID().slice(0, 6)}`,
      description: 'test',
      type: 'individual',
      goal: 1,
      xpReward: 10,
      resetType: 'permanent',
      isActive: true,
      ...fields,
    });
    quests.push(quest);
    return quest;
  };

  const progressRows = (userId, questId) => db.UserQuestProgress.findAll({ where: { userId, questId }, raw: true });
  const events = (userId, questId) =>
    db.ActivityEvent.count({ where: { recipientId: userId, eventType: 'quest_completed', entityId: questId } });
  const totalXp = async (userId) => {
    const a = await db.UserAccount.findByPk(userId, { raw: true });
    return { xp: a.xp, level: a.level };
  };
  const dayXp = async (userId) => (await db.UserDailyActivity.sum('xpEarned', { where: { userId } })) || 0;
  const mine = (result, quest) => result.quests.find((q) => q.questId === quest.id);

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ advanceIndividualQuests, listUserQuests } = await import('../src/Service/questService.js'));
    ({ addXpToLevel } = await import('../src/Service/gameConfig.js'));
  });

  after(async () => {
    const questIds = quests.map((q) => q.id);
    if (questIds.length) {
      await db.UserQuestProgress.destroy({ where: { questId: questIds } });
      await db.Quest.destroy({ where: { id: questIds } });
    }
    const userIds = users.map((u) => u.id);
    if (userIds.length) {
      await db.UserQuestProgress.destroy({ where: { userId: userIds } }); // seeded quests' rows
      await db.UserAccount.destroy({ where: { id: userIds } }); // cascades to UserDailyActivity, ActivityEvent
    }
    await db?.sequelize.close().catch(() => {});
  });

  test('advances quests of the game type, not other types, and pays once at the goal', async () => {
    const user = await createUser();
    const gameType = marker();
    const twoGames = await createQuest({ gameType, goal: 2, xpReward: 7 });
    const other = await createQuest({ gameType: marker(), goal: 1, xpReward: 9 });

    const first = await advanceIndividualQuests(user.id, gameType);
    assert.deepEqual(
      { ...mine(first, twoGames) },
      { questId: twoGames.id, title: twoGames.title, gameType, progress: 1, goal: 2, xpReward: 7, completed: false, justCompleted: false }
    );
    assert.equal(mine(first, other), undefined);
    assert.equal((await progressRows(user.id, other.id)).length, 0);

    const before = await totalXp(user.id);
    const second = await advanceIndividualQuests(user.id, gameType);
    assert.equal(mine(second, twoGames).completed, true);
    assert.equal(mine(second, twoGames).justCompleted, true);
    assert.equal(second.xpAwarded, 7); // the seeded any-game quests were paid by the first call
    assert.deepEqual(await totalXp(user.id), { xp: before.xp + 7, level: before.level });
    assert.equal(await events(user.id, twoGames.id), 1);

    // Permanent and completed: skipped, no second payout or event.
    const third = await advanceIndividualQuests(user.id, gameType);
    assert.equal(mine(third, twoGames), undefined);
    assert.equal(third.xpAwarded, 0);
    assert.deepEqual(await totalXp(user.id), { xp: before.xp + 7, level: before.level });
    assert.equal(await events(user.id, twoGames.id), 1);
    const [row] = await progressRows(user.id, twoGames.id);
    assert.equal(row.progress, 2);
  });

  test('quest XP is recorded for today, in the same amount as the account gets', async () => {
    const user = await createUser();
    const gameType = marker();
    await createQuest({ gameType, xpReward: 12 });
    const result = await advanceIndividualQuests(user.id, gameType);
    assert.ok(result.xpAwarded >= 12);
    assert.equal(await dayXp(user.id), result.xpAwarded);
    assert.equal((await totalXp(user.id)).xp, result.xpAwarded); // level 1 holds 500
  });

  test('a daily quest resets on a new day and pays again', async () => {
    const user = await createUser();
    const gameType = marker();
    const daily = await createQuest({ gameType, resetType: 'daily', xpReward: 5 });

    assert.equal(mine(await advanceIndividualQuests(user.id, gameType), daily).justCompleted, true);
    assert.equal(mine(await advanceIndividualQuests(user.id, gameType), daily), undefined); // done today

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db.UserQuestProgress.update({ lastResetAt: yesterday }, { where: { userId: user.id, questId: daily.id } });
    const again = await advanceIndividualQuests(user.id, gameType);
    assert.equal(mine(again, daily).justCompleted, true);
    assert.equal(await events(user.id, daily.id), 2);
  });

  test('a weekly quest resets after 7 days, not before', async () => {
    const user = await createUser();
    const gameType = marker();
    const weekly = await createQuest({ gameType, resetType: 'weekly', xpReward: 3 });
    await advanceIndividualQuests(user.id, gameType);

    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await db.UserQuestProgress.update({ lastResetAt: threeDaysAgo }, { where: { userId: user.id, questId: weekly.id } });
    assert.equal(mine(await advanceIndividualQuests(user.id, gameType), weekly), undefined);

    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await db.UserQuestProgress.update({ lastResetAt: eightDaysAgo }, { where: { userId: user.id, questId: weekly.id } });
    assert.equal(mine(await advanceIndividualQuests(user.id, gameType), weekly).justCompleted, true);
    assert.equal(await events(user.id, weekly.id), 2);
  });

  test('two games finishing at the same moment pay a quest once and create one progress row (plan D8)', async () => {
    const user = await createUser();
    const gameType = marker();
    const quest = await createQuest({ gameType, xpReward: 11 });

    const results = await Promise.all([advanceIndividualQuests(user.id, gameType), advanceIndividualQuests(user.id, gameType)]);
    const paid = results.filter((r) => mine(r, quest)?.justCompleted);
    assert.equal(paid.length, 1);
    assert.equal((await progressRows(user.id, quest.id)).length, 1);
    assert.equal(await events(user.id, quest.id), 1);
    const totalPaid = results.reduce((sum, r) => sum + r.xpAwarded, 0);
    assert.equal((await totalXp(user.id)).xp, totalPaid);
    assert.equal(await dayXp(user.id), totalPaid);
  });

  test('inactive quests are ignored', async () => {
    const user = await createUser();
    const gameType = marker();
    const inactive = await createQuest({ gameType, isActive: false });
    const result = await advanceIndividualQuests(user.id, gameType);
    assert.equal(mine(result, inactive), undefined);
    assert.equal((await progressRows(user.id, inactive.id)).length, 0);
  });

  test('quest XP levels the account up with the shared rule', async () => {
    const user = await createUser({ xp: 495, level: 1 });
    const gameType = marker();
    await createQuest({ gameType, xpReward: 20 });
    const result = await advanceIndividualQuests(user.id, gameType);
    const expected = addXpToLevel(495, 1, result.xpAwarded);
    assert.equal(expected.leveledUp, true);
    assert.deepEqual(result.account, expected);
    assert.deepEqual(await totalXp(user.id), { xp: expected.xp, level: expected.level });
  });

  test('listUserQuests creates missing rows and applies resets on read', async () => {
    const user = await createUser();
    const gameType = marker();
    const daily = await createQuest({ gameType, resetType: 'daily', goal: 2 });

    const listed = await listUserQuests(user.id);
    const row = listed.find((q) => q.id === daily.id);
    assert.equal(row.userProgress, 0);
    assert.equal(row.completed, false);
    assert.equal((await progressRows(user.id, daily.id)).length, 1);

    await advanceIndividualQuests(user.id, gameType);
    assert.equal((await listUserQuests(user.id)).find((q) => q.id === daily.id).userProgress, 1);

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db.UserQuestProgress.update({ lastResetAt: yesterday }, { where: { userId: user.id, questId: daily.id } });
    assert.equal((await listUserQuests(user.id)).find((q) => q.id === daily.id).userProgress, 0);
    assert.equal((await listUserQuests(user.id)).some((q) => q.id === quests.find((x) => !x.isActive)?.id), false);
  });

  test('a quest deleted after it was listed is skipped, not a failed request', async (t) => {
    const user = await createUser();
    const gameType = marker();
    const gone = await createQuest({ gameType });
    await db.Quest.destroy({ where: { id: gone.id } });
    // As if the quest list was read just before the delete (dev-only DELETE /api/quests/:id, or
    // another test file's cleanup running in parallel).
    t.mock.method(db.Quest, 'findAll', async () => [gone]);

    assert.deepEqual(await listUserQuests(user.id), []);
    assert.deepEqual(await advanceIndividualQuests(user.id, gameType), { quests: [], xpAwarded: 0, account: null });
    assert.equal((await progressRows(user.id, gone.id)).length, 0);
  });

  test('missing userId or gameType does nothing', async () => {
    assert.deepEqual(await advanceIndividualQuests(null, 'term-matching'), { quests: [], xpAwarded: 0, account: null });
    assert.deepEqual(await advanceIndividualQuests(1, ''), { quests: [], xpAwarded: 0, account: null });
  });
});
