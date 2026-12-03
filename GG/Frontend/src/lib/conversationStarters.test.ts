// Unit tests for the conversation starter helpers and the bank's shape (task 068, D6KELE-107).
import { describe, expect, it } from 'vitest';
import { CONVERSATION_PROMPT_CATEGORIES, type ConversationPrompt } from '@/app/constants/conversationPrompts';
import { nextStarter, promptsFor, starterText } from './conversationStarters';

const p = (id: string): ConversationPrompt => ({ id, english: `en ${id}`, korean: `ko ${id}`, emoji: '🙂' });
const pool = [p('a'), p('b'), p('c')];

// Deterministic rand that returns the given values in turn.
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length];
};

describe('starterText', () => {
  it('returns the text for the language', () => {
    expect(starterText(p('a'), 'English')).toBe('en a');
    expect(starterText(p('a'), 'Korean')).toBe('ko a');
  });
});

describe('nextStarter', () => {
  it('picks only from prompts not seen yet', () => {
    const seen = new Set(['a', 'c']);
    for (const r of [0, 0.5, 0.999]) expect(nextStarter(pool, seen, () => r).id).toBe('b');
  });

  it('uses rand to choose among the unseen prompts', () => {
    expect(nextStarter(pool, new Set(), () => 0).id).toBe('a');
    expect(nextStarter(pool, new Set(), () => 0.5).id).toBe('b');
    expect(nextStarter(pool, new Set(), () => 0.999).id).toBe('c');
  });

  it('starts over when all are seen, never repeating the current (last added) one', () => {
    const seen = new Set(['a', 'b', 'c']); // 'c' is the one showing now
    const picks = [0, 0.5, 0.999].map((r) => nextStarter(pool, seen, () => r).id);
    expect(picks).not.toContain('c');
    expect(new Set(picks)).toEqual(new Set(['a', 'b']));
  });

  it('returns the only prompt of a pool of one, even if it was just shown', () => {
    expect(nextStarter([p('solo')], new Set(['solo'])).id).toBe('solo');
  });

  it('ignores seen ids that are not in the pool', () => {
    expect(nextStarter([p('a')], new Set(['x', 'y']), () => 0.7).id).toBe('a');
  });

  it('stays in range if rand returns 1 or a negative number', () => {
    expect(nextStarter(pool, new Set(), () => 1).id).toBe('c');
    expect(nextStarter(pool, new Set(), () => -0.1).id).toBe('a');
  });

  it('shows every prompt once before any repeat when the caller tracks what it showed', () => {
    const seen = new Set<string>();
    const rand = seq(0.9, 0.1, 0.6, 0.3);
    for (let i = 0; i < pool.length; i++) seen.add(nextStarter(pool, seen, rand).id);
    expect(seen).toEqual(new Set(['a', 'b', 'c']));
  });

  it('throws on an empty pool', () => {
    expect(() => nextStarter([], new Set())).toThrow();
  });
});

describe('promptsFor', () => {
  it("returns every prompt for 'all'", () => {
    const total = CONVERSATION_PROMPT_CATEGORIES.reduce((n, c) => n + c.prompts.length, 0);
    expect(promptsFor('all')).toHaveLength(total);
  });

  it('returns one category, and [] for an unknown id', () => {
    expect(promptsFor('food').map((x) => x.id)).toContain('food-1');
    expect(promptsFor('food').every((x) => x.id.startsWith('food-'))).toBe(true);
    expect(promptsFor('no-such-category')).toEqual([]);
  });
});

describe('the bank', () => {
  it('has at least 80 starters in at least 8 categories', () => {
    expect(CONVERSATION_PROMPT_CATEGORIES.length).toBeGreaterThanOrEqual(8);
    expect(promptsFor('all').length).toBeGreaterThanOrEqual(80);
  });

  it('keeps all 20 v5 prompt ids', () => {
    const ids = new Set(promptsFor('all').map((x) => x.id));
    for (const prefix of ['ice', 'hob', 'food', 'cul', 'prac']) {
      for (let i = 1; i <= 4; i++) expect(ids.has(`${prefix}-${i}`)).toBe(true);
    }
  });
});
