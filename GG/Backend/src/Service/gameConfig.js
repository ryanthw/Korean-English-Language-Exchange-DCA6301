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

// AI Tutor XP (ai-tutor.md Behavior 5, team decision 2026-10-11). Top-level keys in game-runtime.json.
const TUTOR_DEFAULTS = {
  tutorXpPerMessage: 2,
  tutorSessionBonusXp: 10,
  tutorSessionBonusMinMessages: 5,
  tutorDailyXpCap: 100,
};

/** The tutor XP keys of game-runtime.json; missing or invalid values (not a whole number ≥ 0) use the defaults. */
export function readTutorConfig(source = {}) {
  const config = {};
  for (const [key, fallback] of Object.entries(TUTOR_DEFAULTS)) {
    const value = Number(source?.[key]);
    config[key] = source?.[key] != null && Number.isInteger(value) && value >= 0 ? value : fallback;
  }
  return Object.freeze(config);
}

export const TUTOR = readTutorConfig(runtime);

/**
 * Adds `amount` XP to an account at (`xp`, `level`) with the level-up rule every XP writer uses
 * (useraccount.xp counts XP inside the current level). Pure.
 */
export function addXpToLevel(xp, level, amount) {
  let newXp = (Number(xp) || 0) + Math.max(0, Number(amount) || 0);
  let newLevel = Math.max(1, Math.floor(Number(level)) || 1);
  let leveledUp = false;
  while (newXp >= xpForLevel(newLevel)) {
    newXp -= xpForLevel(newLevel);
    newLevel += 1;
    leveledUp = true;
  }
  return { xp: newXp, level: newLevel, leveledUp };
}

/**
 * The level an account at (`xp`, `level`) had before it gained its last `amount` XP: the inverse of
 * addXpToLevel, never below level 1. The tutor's /end uses it to report a level-up across the whole
 * session (task 072). Pure.
 */
export function levelBeforeXp(xp, level, amount) {
  let remaining = Math.max(0, Number(amount) || 0);
  let curXp = Math.max(0, Number(xp) || 0);
  let curLevel = Math.max(1, Math.floor(Number(level)) || 1);
  while (remaining > curXp && curLevel > 1) {
    remaining -= curXp;
    curLevel -= 1;
    curXp = xpForLevel(curLevel);
  }
  return curLevel;
}
