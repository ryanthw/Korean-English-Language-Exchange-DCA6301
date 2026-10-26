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

test('the shipped config matches the contract defaults', () => {
  assert.deepEqual({ ...DASHBOARD }, DEFAULTS);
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
