// Unit tests for the Quests view's pure display rules (task 076, D6KELE-80; plan D9).
import { describe, expect, it } from 'vitest';
import type { UserQuest } from '@/api/questsApi';
import {
  completedLabel,
  gameTypeLabel,
  openQuestCount,
  questPercent,
  resetLabel,
  soloGameForQuest,
  sortQuests,
} from './questDisplay';

const en = (english: string) => english;
const ko = (_english: string, korean: string) => korean;

const quest = (id: number, userProgress: number, goal: number, completed = false, extra: Partial<UserQuest> = {}): UserQuest => ({
  id,
  title: `Quest ${id}`,
  description: '',
  type: 'individual',
  gameType: 'term-matching',
  goal,
  xpReward: 10,
  resetType: 'permanent',
  userProgress,
  completed,
  ...extra,
});

describe('questPercent', () => {
  it('rounds progress / goal to a whole percent', () => {
    expect(questPercent(1, 3)).toBe(33);
    expect(questPercent(2, 3)).toBe(67);
    expect(questPercent(0, 2)).toBe(0);
  });

  it('caps at 100 when progress passes the goal', () => {
    expect(questPercent(5, 2)).toBe(100);
  });

  it('treats a missing or zero goal as 1 and negative progress as 0', () => {
    expect(questPercent(1, 0)).toBe(100);
    expect(questPercent(-3, 4)).toBe(0);
    expect(questPercent(Number.NaN, 4)).toBe(0);
  });
});

describe('sortQuests (plan D9)', () => {
  it('puts open quests first, closest to done first, then completed ones', () => {
    const sorted = sortQuests([quest(1, 3, 3, true), quest(2, 0, 3), quest(3, 1, 2), quest(4, 2, 3)]);
    expect(sorted.map((q) => q.id)).toEqual([4, 3, 2, 1]);
  });

  it('breaks ties by smaller goal, then by id', () => {
    const sorted = sortQuests([quest(9, 0, 3), quest(5, 0, 1), quest(7, 0, 3)]);
    expect(sorted.map((q) => q.id)).toEqual([5, 7, 9]);
  });

  it('does not change the input array', () => {
    const input = [quest(2, 0, 3), quest(1, 2, 3)];
    sortQuests(input);
    expect(input.map((q) => q.id)).toEqual([2, 1]);
  });
});

describe('soloGameForQuest', () => {
  it('maps each game type to its solo game', () => {
    expect(soloGameForQuest('term-matching')).toBe('vocab');
    expect(soloGameForQuest('grammar-quiz')).toBe('grammar');
    expect(soloGameForQuest('pronunciation-drill')).toBe('pronunciation');
  });

  it('starts Term Matching for any-game and unknown quests', () => {
    expect(soloGameForQuest(null)).toBe('vocab');
    expect(soloGameForQuest('something-new')).toBe('vocab');
  });
});

describe('labels', () => {
  it('gameTypeLabel names every game type in both languages', () => {
    expect(gameTypeLabel('term-matching', en)).toBe('Term Matching');
    expect(gameTypeLabel('grammar-quiz', ko)).toBe('문법 퀴즈');
    expect(gameTypeLabel('pronunciation-drill', en)).toBe('Pronunciation Drill');
    expect(gameTypeLabel(null, en)).toBe('Any game');
    expect(gameTypeLabel(null, ko)).toBe('모든 게임');
  });

  it('resetLabel: daily, weekly, and one-time for everything else', () => {
    expect(resetLabel('daily', en)).toBe('Daily');
    expect(resetLabel('weekly', ko)).toBe('매주');
    expect(resetLabel('permanent', en)).toBe('One-time');
  });

  it('completedLabel says when a resetting quest is done', () => {
    expect(completedLabel('daily', en)).toBe('Done today');
    expect(completedLabel('weekly', en)).toBe('Done this week');
    expect(completedLabel('permanent', ko)).toBe('완료');
  });
});

describe('openQuestCount', () => {
  it('counts quests that are not completed', () => {
    expect(openQuestCount([quest(1, 0, 1), quest(2, 1, 1, true), quest(3, 1, 2)])).toBe(2);
  });

  it('is 0 for null (request failed) or an empty list', () => {
    expect(openQuestCount(null)).toBe(0);
    expect(openQuestCount([])).toBe(0);
  });
});
