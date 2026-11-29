// Unit tests for the dashboard block of config/game-runtime.json (task 005).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DASHBOARD, readDashboardConfig } from '../src/Service/gameConfig.js';

const DEFAULTS = {
  meetingSoonHours: 24,
  onlineWindowMinutes: 5,
  badgeCloseRatio: 0.6,
  weakPronunciationScore: 70,
  weakPronunciationWindow: 5,
  dismissHours: 24,
  tutorEnabled: false,
};

test('the shipped config matches the contract defaults, except tutorEnabled (on since the tutor UI shipped, task 041)', () => {
  assert.deepEqual({ ...DASHBOARD }, { ...DEFAULTS, tutorEnabled: true });
});

test('a missing block or missing keys use the defaults', () => {
  assert.deepEqual({ ...readDashboardConfig(undefined) }, DEFAULTS);
  assert.deepEqual({ ...readDashboardConfig({ dismissHours: 12 }) }, { ...DEFAULTS, dismissHours: 12 });
});

test('bad values fall back instead of turning into NaN or truthy strings', () => {
  const config = readDashboardConfig({ badgeCloseRatio: 'lots', meetingSoonHours: null, tutorEnabled: 'yes' });
  assert.equal(config.badgeCloseRatio, 0.6);
  assert.equal(config.meetingSoonHours, 24);
  assert.equal(config.tutorEnabled, false);
  assert.equal(readDashboardConfig({ tutorEnabled: true }).tutorEnabled, true);
  assert.equal(readDashboardConfig({ weakPronunciationScore: '65' }).weakPronunciationScore, 65);
});

test('out-of-range values fall back to the defaults', () => {
  const config = readDashboardConfig({
    dismissHours: -1,
    onlineWindowMinutes: 0,
    weakPronunciationWindow: 2.5,
    badgeCloseRatio: 1.5,
    weakPronunciationScore: 0,
    meetingSoonHours: -24,
  });
  assert.deepEqual({ ...config }, DEFAULTS);
  assert.equal(readDashboardConfig({ badgeCloseRatio: 1 }).badgeCloseRatio, 1);
  assert.equal(readDashboardConfig({ weakPronunciationWindow: 3 }).weakPronunciationWindow, 3);
});

test('the result is frozen', () => {
  assert.throws(() => { DASHBOARD.dismissHours = 1; }, TypeError); // ES modules are strict
});

// AI Tutor XP keys (task 026; ai-tutor.md Behavior 5).
test('the shipped tutor XP config matches ai-tutor.md', async () => {
  const { TUTOR } = await import('../src/Service/gameConfig.js');
  assert.deepEqual({ ...TUTOR }, {
    tutorXpPerMessage: 2,
    tutorSessionBonusXp: 10,
    tutorSessionBonusMinMessages: 5,
    tutorDailyXpCap: 100,
  });
});

test('tutor XP keys fall back on missing, negative or fractional values', async () => {
  const { readTutorConfig } = await import('../src/Service/gameConfig.js');
  const config = readTutorConfig({ tutorXpPerMessage: 3, tutorDailyXpCap: -1, tutorSessionBonusXp: 2.5, tutorSessionBonusMinMessages: 'x' });
  assert.deepEqual({ ...config }, {
    tutorXpPerMessage: 3,
    tutorSessionBonusXp: 10,
    tutorSessionBonusMinMessages: 5,
    tutorDailyXpCap: 100,
  });
  assert.equal(readTutorConfig(undefined).tutorXpPerMessage, 2);
  assert.equal(readTutorConfig({ tutorXpPerMessage: 0 }).tutorXpPerMessage, 0);
});

test('addXpToLevel applies the same level-up rule as the game routes', async () => {
  const { addXpToLevel } = await import('../src/Service/gameConfig.js');
  assert.deepEqual(addXpToLevel(498, 1, 2), { xp: 0, level: 2, leveledUp: true });
  assert.deepEqual(addXpToLevel(10, 2, 2), { xp: 12, level: 2, leveledUp: false });
  assert.deepEqual(addXpToLevel(0, 1, 1600), { xp: 100, level: 3, leveledUp: true }); // 500 + 1000, then 100 into level 3
  assert.deepEqual(addXpToLevel(5, 0, -3), { xp: 5, level: 1, leveledUp: false });
});

test('levelBeforeXp undoes addXpToLevel (task 072)', async () => {
  const { addXpToLevel, levelBeforeXp } = await import('../src/Service/gameConfig.js');
  assert.equal(levelBeforeXp(12, 2, 2), 2, 'no level crossed');
  assert.equal(levelBeforeXp(10, 2, 10), 2, 'exactly back to the start of the level');
  assert.equal(levelBeforeXp(5, 2, 10), 1, 'one level');
  assert.equal(levelBeforeXp(100, 3, 1600), 1, 'two levels');
  assert.equal(levelBeforeXp(0, 1, 50), 1, 'never below level 1');
  assert.equal(levelBeforeXp(5, 2, 0), 2, 'no XP');
  assert.equal(levelBeforeXp(5, 2, -3), 2, 'negative amount is ignored');
  for (const [xp, level, amount] of [[498, 1, 2], [0, 1, 1600], [250, 4, 3000], [10, 2, 7]]) {
    const after = addXpToLevel(xp, level, amount);
    assert.equal(levelBeforeXp(after.xp, after.level, amount), level, `round trip ${xp}/${level}/+${amount}`);
  }
});
