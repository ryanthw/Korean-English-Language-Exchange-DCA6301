// Unit tests for the "For you" card copy: the journalToday card (task 066, D6KELE-105).
import { describe, expect, it } from 'vitest';
import { buildCardCopy, visibleRecommendations } from './recommendations';
import { allRecommendationsFixture } from './dashboardFixture';
import type { Recommendation } from './types';

const en = (english: string) => english;
const ko = (_english: string, korean: string) => korean;

const journal: Recommendation = {
  key: 'journal-today',
  priority: 8,
  reasonKey: 'journalToday',
  params: {},
  action: { route: '/journal' },
};

describe('buildCardCopy: journalToday', () => {
  it('has the English text and button', () => {
    expect(buildCardCopy(journal, en)).toEqual({ text: "Write today's journal entry", buttonLabel: 'Write' });
  });

  it('has the Korean text and button', () => {
    expect(buildCardCopy(journal, ko)).toEqual({ text: '오늘의 일기를 써 보세요', buttonLabel: '쓰기' });
  });

  it('needs no params', () => {
    expect(buildCardCopy({ ...journal, params: undefined as unknown as Recommendation['params'] }, en)).not.toBeNull();
  });
});

describe('allRecommendationsFixture', () => {
  it('includes the journal card, opening /journal', () => {
    const card = allRecommendationsFixture.find((r) => r.reasonKey === 'journalToday');
    expect(card?.action.route).toBe('/journal');
    expect(card && buildCardCopy(card, en)).not.toBeNull();
  });

  it('hides the journal card once dismissed', () => {
    expect(visibleRecommendations([journal], new Set(['journal-today']))).toEqual([]);
  });
});
