// Unit tests for the recommendation rules (task 005): each rule firing and not firing,
// ranking, the 3–5 card count, dismissals, the fill (plan Q1) and the helpers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecommendations,
  openQuests,
  questNeedsReset,
  validateKey,
  MAX_CARDS,
} from '../src/Service/recommendationService.js';
import { readDashboardConfig } from '../src/Service/gameConfig.js';

const config = readDashboardConfig({});
const now = new Date('2026-10-25T16:00:00Z');
const inHours = (h) => new Date(now.getTime() + h * 3600000).toISOString();

/** A user for whom no rule fires (and who has friends, so the fill adds nothing). */
const quiet = (overrides = {}) => ({
  meetings: [],
  streak: { days: 0, practicedToday: true },
  onlineFriends: [],
  today: { gamesCompleted: 1, tutorSessions: 1, journalEntries: 1 },
  friendsCount: 3,
  nextBadges: [],
  recentDrillScores: [],
  quests: [],
  dismissedKeys: [],
  ...overrides,
});

const keys = (facts, cfg = config) => buildRecommendations(facts, cfg, now).map((c) => c.key);
const find = (facts, reasonKey, cfg = config) =>
  buildRecommendations(facts, cfg, now).find((c) => c.reasonKey === reasonKey);

describe('rule 1: meeting soon', () => {
  const meeting = (id, h) => ({ id, partner: { id: 50 + id, firstName: 'Minji', photo: null }, startsAt: inHours(h), endsAt: inHours(h + 1), topic: null });

  test('fires for the soonest meeting within 24 h, hours rounded up', () => {
    const c = find(quiet({ meetings: [meeting(2, 5.2), meeting(1, 3.5)] }), 'meetingSoon');
    assert.deepEqual(c, {
      key: 'meeting:1', priority: 1, reasonKey: 'meetingSoon',
      params: { name: 'Minji', hours: 4 }, action: { route: '/schedule' },
    });
  });

  test('hours is at least 1', () => {
    assert.equal(find(quiet({ meetings: [meeting(1, 0.01)] }), 'meetingSoon').params.hours, 1);
  });

  test('does not fire beyond meetingSoonHours, or with no meetings', () => {
    assert.equal(find(quiet({ meetings: [meeting(1, 24.5)] }), 'meetingSoon'), undefined);
    assert.equal(find(quiet(), 'meetingSoon'), undefined);
    const wide = readDashboardConfig({ meetingSoonHours: 48 });
    assert.equal(find(quiet({ meetings: [meeting(1, 24.5)] }), 'meetingSoon', wide).key, 'meeting:1');
  });
});

describe('rule 2: streak at risk', () => {
  test('fires for a streak of 2+ days with nothing today', () => {
    const c = find(quiet({ streak: { days: 4, practicedToday: false } }), 'streakAtRisk');
    assert.deepEqual(c, { key: 'streak', priority: 2, reasonKey: 'streakAtRisk', params: { days: 4 }, action: { route: '/games' } });
  });

  test('does not fire after practicing today or for a 1-day streak', () => {
    assert.equal(find(quiet({ streak: { days: 4, practicedToday: true } }), 'streakAtRisk'), undefined);
    assert.equal(find(quiet({ streak: { days: 1, practicedToday: false } }), 'streakAtRisk'), undefined);
  });
});

describe('rule 3: say hi', () => {
  test('fires once, for the most recently active friend', () => {
    const cards = buildRecommendations(quiet({ onlineFriends: [{ id: 31, firstName: 'Jisoo' }, { id: 32, firstName: 'Tom' }] }), config, now);
    const sayHi = cards.filter((c) => c.reasonKey === 'sayHi');
    assert.deepEqual(sayHi, [{ key: 'say-hi:31', priority: 3, reasonKey: 'sayHi', params: { name: 'Jisoo' }, action: { route: '/chat/31' } }]);
  });

  test('does not fire with nobody online', () => {
    assert.equal(find(quiet(), 'sayHi'), undefined);
  });

  test('a dismissed friend makes way for the next one online', () => {
    const facts = quiet({ onlineFriends: [{ id: 31, firstName: 'Jisoo' }, { id: 32, firstName: 'Tom' }], dismissedKeys: ['say-hi:31'] });
    assert.equal(find(facts, 'sayHi').key, 'say-hi:32');
  });
});

describe('rule 4: try the tutor', () => {
  const on = readDashboardConfig({ tutorEnabled: true });

  test('fires when enabled, nobody is online and no tutor session today', () => {
    const c = find(quiet({ today: { gamesCompleted: 1, tutorSessions: 0 } }), 'tryTutor', on);
    assert.deepEqual(c, { key: 'tutor', priority: 4, reasonKey: 'tryTutor', params: {}, action: { route: '/tutor' } });
  });

  test('does not fire while tutorEnabled is false (the default)', () => {
    assert.equal(find(quiet({ today: { gamesCompleted: 1, tutorSessions: 0 } }), 'tryTutor'), undefined);
  });

  test('does not fire with a friend online or a tutor session today', () => {
    assert.equal(find(quiet({ today: { gamesCompleted: 1, tutorSessions: 0 }, onlineFriends: [{ id: 3, firstName: 'A' }] }), 'tryTutor', on), undefined);
    assert.equal(find(quiet(), 'tryTutor', on), undefined);
  });
});

describe('rule 5: find a partner', () => {
  test('fires with no friends, without a name', () => {
    const c = find(quiet({ friendsCount: 0 }), 'findPartner');
    assert.deepEqual(c, { key: 'find-partner', priority: 5, reasonKey: 'findPartner', params: {}, action: { route: '/discover' } });
  });

  test('names the top match when the facts have one (task 028)', () => {
    const c = find(quiet({ friendsCount: 0, topMatchName: 'Mina' }), 'findPartner');
    assert.deepEqual(c.params, { name: 'Mina' });
    assert.deepEqual(find(quiet({ friendsCount: 0, topMatchName: null }), 'findPartner').params, {});
  });

  test('does not fire with friends when enough other cards apply', () => {
    const facts = quiet({ streak: { days: 3, practicedToday: false }, onlineFriends: [{ id: 3, firstName: 'A' }], today: { gamesCompleted: 0, tutorSessions: 0 } });
    assert.equal(find(facts, 'findPartner'), undefined);
  });
});

describe('rule 6: badge close', () => {
  const badges = [
    { badgeId: 7, name: 'Vocab Builder', icon: null, tier: 'silver', progress: 6, goal: 10, criteriaType: 'term_matching_played' },
    { badgeId: 8, name: 'Getting Started', icon: null, tier: 'bronze', progress: 4, goal: 5, criteriaType: 'games_played' },
  ];

  test('fires for the badge closest to done at ≥ 60 %', () => {
    const c = find(quiet({ nextBadges: badges }), 'badgeClose');
    assert.deepEqual(c, {
      key: 'badge:8', priority: 6, reasonKey: 'badgeClose',
      params: { badge: 'Getting Started', remaining: 1, criteriaType: 'games_played' }, action: { route: '/games' },
    });
  });

  test('does not fire below the ratio when enough other cards apply', () => {
    const low = [{ ...badges[0], progress: 5 }];
    const facts = quiet({ nextBadges: low, streak: { days: 3, practicedToday: false }, today: { gamesCompleted: 0, tutorSessions: 1 }, onlineFriends: [{ id: 3, firstName: 'A' }] });
    assert.equal(find(facts, 'badgeClose'), undefined);
    assert.equal(find(facts, 'badgeClose', readDashboardConfig({ badgeCloseRatio: 0.5 })).key, 'badge:7');
  });
});

describe('rule 7: weak pronunciation', () => {
  test('fires when the last 5 drills average under 70', () => {
    const c = find(quiet({ recentDrillScores: [60, 72, 65, 68, 70, 100] }), 'weakPronunciation');
    assert.deepEqual(c, { key: 'weak-pronunciation', priority: 7, reasonKey: 'weakPronunciation', params: { score: 67 }, action: { route: '/games' } });
  });

  test('does not fire at 70+, or before a full window of drills (plan Q4)', () => {
    assert.equal(find(quiet({ recentDrillScores: [70, 70, 70, 70, 70] }), 'weakPronunciation'), undefined);
    assert.equal(find(quiet({ recentDrillScores: [10, 10, 10, 10] }), 'weakPronunciation'), undefined);
    assert.equal(find(quiet({ recentDrillScores: [10, 10, 10] }), 'weakPronunciation', readDashboardConfig({ weakPronunciationWindow: 3 })).params.score, 10);
  });
});

describe('rule 8: active quest', () => {
  test('fires for the first open quest', () => {
    const c = find(quiet({ quests: [{ questId: 4, title: 'Play 3 games', progress: 2, goal: 3 }, { questId: 5, title: 'X', progress: 0, goal: 1 }] }), 'questActive');
    assert.deepEqual(c, { key: 'quest:4', priority: 8, reasonKey: 'questActive', params: { quest: 'Play 3 games', progress: 2, goal: 3 }, action: { route: '/games?view=quests&quest=4' } });
  });

  test('does not fire without open quests', () => {
    assert.equal(find(quiet(), 'questActive'), undefined);
  });
});

describe('rule 9: play a game today', () => {
  test('fires with no game today (including no activity row)', () => {
    assert.deepEqual(find(quiet({ today: { gamesCompleted: 0, tutorSessions: 1 } }), 'playGameToday'),
      { key: 'play-today', priority: 9, reasonKey: 'playGameToday', params: {}, action: { route: '/games' } });
    assert.equal(find(quiet({ today: null }), 'playGameToday').key, 'play-today');
  });

  test('does not fire after a game today, and the fill never re-adds it (AC3)', () => {
    assert.equal(find(quiet({ friendsCount: 0 }), 'playGameToday'), undefined);
    assert.ok(!keys(quiet()).includes('play-today'));
  });
});

describe("rule 10: write today's journal (task 066)", () => {
  test('fires with no checked journal entry today (including no activity row)', () => {
    assert.deepEqual(find(quiet({ today: { gamesCompleted: 1, tutorSessions: 1, journalEntries: 0 } }), 'journalToday'),
      { key: 'journal-today', priority: 8, reasonKey: 'journalToday', params: {}, action: { route: '/journal' } });
    assert.equal(find(quiet({ today: null }), 'journalToday').key, 'journal-today');
    assert.equal(find(quiet({ today: { gamesCompleted: 1, tutorSessions: 1 } }), 'journalToday').key, 'journal-today');
  });

  test("does not fire after the day's first checked entry, and the fill never re-adds it", () => {
    assert.equal(find(quiet({ friendsCount: 0 }), 'journalToday'), undefined);
    assert.ok(!keys(quiet()).includes('journal-today'));
  });

  test('can be dismissed', () => {
    const facts = quiet({ today: { gamesCompleted: 1, tutorSessions: 1, journalEntries: 0 } });
    assert.equal(find({ ...facts, dismissedKeys: ['journal-today'] }, 'journalToday'), undefined);
  });

  test('ranks with the quest card, above play-today', () => {
    const facts = quiet({
      today: { gamesCompleted: 0, tutorSessions: 1, journalEntries: 0 },
      quests: [{ questId: 4, title: 'Play 3 games', progress: 2, goal: 3 }],
    });
    assert.deepEqual(keys(facts).slice(-3), ['quest:4', 'journal-today', 'play-today']);
  });
});

describe('ranking and count', () => {
  const busy = quiet({
    meetings: [{ id: 1, partner: { id: 9, firstName: 'Minji', photo: null }, startsAt: inHours(2), endsAt: inHours(3), topic: null }],
    streak: { days: 5, practicedToday: false },
    onlineFriends: [{ id: 31, firstName: 'Jisoo' }],
    today: { gamesCompleted: 0, tutorSessions: 0 },
    friendsCount: 0,
    nextBadges: [{ badgeId: 8, name: 'Getting Started', progress: 4, goal: 5, criteriaType: 'games_played' }],
    recentDrillScores: [50, 50, 50, 50, 50],
    quests: [{ questId: 4, title: 'Play 3 games', progress: 1, goal: 3 }],
  });

  test('time-sensitive cards come first: meeting, streak, online (IP US2 AC3)', () => {
    const cards = buildRecommendations(busy, config, now);
    assert.equal(cards.length, MAX_CARDS);
    assert.deepEqual(cards.map((c) => c.key), ['meeting:1', 'streak', 'say-hi:31', 'find-partner', 'badge:8']);
    assert.deepEqual(cards.map((c) => c.priority), [1, 2, 3, 5, 6]);
  });

  test('dismissed keys are dropped and the next rule moves up', () => {
    assert.deepEqual(keys({ ...busy, dismissedKeys: ['streak', 'meeting:1'] }), ['say-hi:31', 'find-partner', 'badge:8', 'weak-pronunciation', 'quest:4']);
  });

  test('3–5 cards when enough rules apply', () => {
    const three = quiet({ streak: { days: 3, practicedToday: false }, today: { gamesCompleted: 0, tutorSessions: 1, journalEntries: 1 }, onlineFriends: [{ id: 3, firstName: 'A' }] });
    assert.equal(keys(three).length, 3);
  });

  test('params carry first names only, never other profile fields (AC4)', () => {
    const facts = { ...busy, onlineFriends: [{ id: 31, firstName: 'Jisoo', lastName: 'Kim', email: 'x@example.com' }] };
    for (const c of buildRecommendations(facts, config, now)) {
      assert.ok(!('lastName' in c.params) && !('email' in c.params));
      for (const value of Object.values(c.params)) assert.ok(['string', 'number'].includes(typeof value));
    }
  });
});

describe('fill below 3 cards (plan Q1)', () => {
  test('adds the closest badge at any ratio, then find-partner', () => {
    const facts = quiet({ nextBadges: [{ badgeId: 7, name: 'Vocab Builder', progress: 1, goal: 10, criteriaType: 'term_matching_played' }] });
    assert.deepEqual(keys(facts), ['find-partner', 'badge:7']);
  });

  test('stops once there are 3 cards', () => {
    const facts = quiet({
      streak: { days: 3, practicedToday: false },
      today: { gamesCompleted: 0, tutorSessions: 1, journalEntries: 1 },
      nextBadges: [{ badgeId: 7, name: 'Vocab Builder', progress: 1, goal: 10, criteriaType: 'term_matching_played' }],
    });
    assert.deepEqual(keys(facts), ['streak', 'badge:7', 'play-today']);
  });

  test('respects dismissals and can return fewer than 3', () => {
    assert.deepEqual(keys(quiet({ dismissedKeys: ['find-partner'] })), []);
    assert.deepEqual(keys(quiet()), ['find-partner']);
  });

  test('does not add a second badge card', () => {
    const facts = quiet({
      nextBadges: [
        { badgeId: 8, name: 'Getting Started', progress: 4, goal: 5, criteriaType: 'games_played' },
        { badgeId: 7, name: 'Vocab Builder', progress: 1, goal: 10, criteriaType: 'term_matching_played' },
      ],
    });
    assert.deepEqual(keys(facts), ['find-partner', 'badge:8']);
  });
});

describe('openQuests', () => {
  const row = (overrides) => ({ questId: 1, title: 'Q', goal: 3, resetType: 'permanent', progress: 0, completed: false, lastResetAt: null, ...overrides });

  test('keeps unstarted and in-progress quests, closest to done first (plan Q2)', () => {
    const rows = [row({ questId: 1, progress: null }), row({ questId: 2, progress: 2 }), row({ questId: 3, progress: 1, goal: 2 })];
    assert.deepEqual(openQuests(rows, now).map((q) => q.questId), [2, 3, 1]);
    assert.equal(openQuests(rows, now)[2].progress, 0);
  });

  test('drops completed quests', () => {
    assert.deepEqual(openQuests([row({ completed: true, progress: 3 })], now), []);
  });

  test("treats yesterday's completed daily quest as open again, without writing", () => {
    const yesterday = new Date(now.getTime() - 26 * 3600000);
    const [q] = openQuests([row({ resetType: 'daily', completed: true, progress: 3, lastResetAt: yesterday })], now);
    assert.deepEqual(q, { questId: 1, title: 'Q', goal: 3, progress: 0 });
  });

  test('questNeedsReset mirrors v5', () => {
    assert.equal(questNeedsReset('permanent', new Date(0), now), false);
    assert.equal(questNeedsReset('daily', null, now), false);
    assert.equal(questNeedsReset('daily', now, now), false);
    assert.equal(questNeedsReset('weekly', new Date(now.getTime() - 6 * 86400000), now), false);
    assert.equal(questNeedsReset('weekly', new Date(now.getTime() - 7 * 86400000), now), true);
  });
});

describe('validateKey', () => {
  test('accepts every key shape the rules produce, trimmed', () => {
    for (const key of ['meeting:5', 'say-hi:31', 'badge:7', 'quest:12', 'streak', 'tutor',
      'find-partner', 'weak-pronunciation', 'play-today', 'journal-today']) assert.equal(validateKey(key), key);
    assert.equal(validateKey('  streak '), 'streak');
  });

  test('rejects unknown shapes, empty, blank, too long and non-strings', () => {
    for (const bad of ['', '   ', 'junk', 'say-hi:', 'say-hi:abc', 'badge:7:extra', 'Streak', 'friend:3',
      `quest:${'1'.repeat(95)}`, undefined, null, 31]) assert.equal(validateKey(bad), null, String(bad));
  });
});
