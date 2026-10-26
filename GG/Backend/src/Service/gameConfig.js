import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const runtimePath = join(__dirname, '../../config/game-runtime.json');
const runtime = JSON.parse(readFileSync(runtimePath, 'utf8'));

export const XP_PER_LEVEL = Number(runtime.xpPerLevel ?? 500);
export const CHALLENGE_XP_BONUS = Number(runtime.challengeXpBonus ?? 25);
export const CHALLENGE_ACTIVE_STATUSES = runtime.challengeActiveStatuses ?? ['accepted', 'in_progress'];

const DASHBOARD_DEFAULTS = {
  meetingSoonHours: 24,
  onlineWindowMinutes: 5,
  badgeCloseRatio: 0.6,
  weakPronunciationScore: 70,
  weakPronunciationWindow: 5,
  dismissHours: 24,
  tutorEnabled: false,
};

// Allowed range per numeric key, so a typo (e.g. dismissHours: -1) can't quietly disable a rule.
const positive = (v) => v > 0;
const DASHBOARD_VALID = {
  meetingSoonHours: positive,
  onlineWindowMinutes: positive,
  badgeCloseRatio: (v) => v > 0 && v <= 1,
  weakPronunciationScore: (v) => v > 0 && v <= 100,
  weakPronunciationWindow: (v) => Number.isInteger(v) && v > 0,
  dismissHours: positive,
};

/** The `dashboard` block (home-dashboard.md → Config); missing, non-numeric or out-of-range keys fall back to the defaults. */
export function readDashboardConfig(block = {}) {
  const config = {};
  for (const [key, fallback] of Object.entries(DASHBOARD_DEFAULTS)) {
    if (typeof fallback === 'boolean') {
      config[key] = typeof block?.[key] === 'boolean' ? block[key] : fallback;
    } else {
      const value = Number(block?.[key]);
      config[key] = block?.[key] != null && Number.isFinite(value) && DASHBOARD_VALID[key](value) ? value : fallback;
    }
  }
  return Object.freeze(config);
}

export const DASHBOARD = readDashboardConfig(runtime.dashboard);

/**
 * XP needed to finish `level` (useraccount.xp counts XP inside the current level).
 * Every level-up loop and the dashboard read it, so a curve change happens here (task 003, D7, R3).
 */
export function xpForLevel(level) {
  const lvl = Math.max(1, Math.floor(Number(level)) || 1);
  return lvl * XP_PER_LEVEL;
}
