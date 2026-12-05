// Unit tests for questService's pure rules (task 076, D6KELE-80).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { nextQuestState, questNeedsReset } from '../src/Service/questService.js';
import { questNeedsReset as reExported } from '../src/Service/recommendationService.js';

const at = (iso) => new Date(iso);

describe('questNeedsReset', () => {
  const now = at('2026-11-27T15:00:00');

  test('permanent quests and rows without lastResetAt never reset', () => {
    assert.equal(questNeedsReset('permanent', at('2020-01-01T00:00:00'), now), false);
    assert.equal(questNeedsReset('daily', null, now), false);
    assert.equal(questNeedsReset('weekly', undefined, now), false);
  });

  test('daily resets on a new server-local date', () => {
    assert.equal(questNeedsReset('daily', at('2026-11-27T00:01:00'), now), false);
    assert.equal(questNeedsReset('daily', at('2026-11-26T23:59:00'), now), true);
  });

  test('weekly resets after 7 × 24 h', () => {
    assert.equal(questNeedsReset('weekly', at('2026-11-20T15:00:01'), now), false);
    assert.equal(questNeedsReset('weekly', at('2026-11-20T15:00:00'), now), true);
  });

  test('an unknown reset type never resets', () => {
    assert.equal(questNeedsReset('monthly', at('2020-01-01T00:00:00'), now), false);
  });

  test('recommendationService uses the same rule (plan D7)', () => {
    assert.equal(reExported, questNeedsReset);
  });
});

describe('nextQuestState', () => {
  const now = at('2026-11-27T15:00:00');
  const today = at('2026-11-27T08:00:00');
  const yesterday = at('2026-11-26T08:00:00');
  const permanent = { goal: 3, resetType: 'permanent' };
  const daily = { goal: 1, resetType: 'daily' };

  test('a new row starts at 1', () => {
    assert.deepEqual(nextQuestState(null, permanent, now), { reset: false, skip: false, progress: 1, completedNow: false });
  });

  test('adds one and completes at the goal', () => {
    assert.deepEqual(nextQuestState({ progress: 1, completed: false, lastResetAt: today }, permanent, now),
      { reset: false, skip: false, progress: 2, completedNow: false });
    assert.deepEqual(nextQuestState({ progress: 2, completed: false, lastResetAt: today }, permanent, now),
      { reset: false, skip: false, progress: 3, completedNow: true });
  });

  test('a goal of 0 or missing counts as 1', () => {
    assert.equal(nextQuestState(null, { goal: 0, resetType: 'permanent' }, now).completedNow, true);
    assert.equal(nextQuestState(null, { resetType: 'permanent' }, now).completedNow, true);
  });

  test('a completed quest is skipped and keeps its progress', () => {
    assert.deepEqual(nextQuestState({ progress: 3, completed: true, lastResetAt: today }, permanent, now),
      { reset: false, skip: true, progress: 3, completedNow: false });
    assert.deepEqual(nextQuestState({ progress: 1, completed: true, lastResetAt: today }, daily, now),
      { reset: false, skip: true, progress: 1, completedNow: false });
  });

  test('a daily quest completed yesterday resets and can complete again', () => {
    assert.deepEqual(nextQuestState({ progress: 1, completed: true, lastResetAt: yesterday }, daily, now),
      { reset: true, skip: false, progress: 1, completedNow: true });
  });

  test('a reset discards old progress', () => {
    assert.deepEqual(nextQuestState({ progress: 5, completed: false, lastResetAt: yesterday }, { goal: 10, resetType: 'daily' }, now),
      { reset: true, skip: false, progress: 1, completedNow: false });
  });
});
