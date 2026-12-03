// Unit tests for the conversation starter picker (task 069, D6KELE-108; helpers from task 068).
import { describe, expect, it } from 'vitest';
import type { ConversationPrompt } from '../constants/conversationPrompts';
import { CONVERSATION_PROMPT_CATEGORIES } from '../constants/conversationPrompts';
import { advanceStarter, nextStarter, poolExhausted, promptsFor, starterText, toStarterLanguage } from './conversationStarters';

const p = (id: string): ConversationPrompt => ({ id, english: `en ${id}`, korean: `ko ${id}`, emoji: '🙂' });
const pool = ['a', 'b', 'c', 'd'].map(p);

describe('starterText', () => {
  it('returns the text in the requested language only', () => {
    expect(starterText(pool[0], 'English')).toBe('en a');
    expect(starterText(pool[0], 'Korean')).toBe('ko a');
  });
});

describe('nextStarter', () => {
  it('never picks a seen prompt while unseen ones remain', () => {
    const seen = new Set(['a', 'b', 'c']);
    for (const r of [0, 0.3, 0.6, 0.99]) expect(nextStarter(pool, seen, () => r).id).toBe('d');
  });

  it('shows every prompt once before any repeats (driven like the call UI)', () => {
    const seen = new Set<string>();
    const shown: string[] = [];
    let rand = 0.37;
    for (let i = 0; i < pool.length; i++) {
      const next = nextStarter(pool, seen, () => (rand = (rand * 7.3) % 1));
      seen.add(next.id);
      shown.push(next.id);
    }
    expect([...shown].sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(poolExhausted(pool, seen)).toBe(true);
  });

  it('starts over without repeating the current prompt when the pool is used up', () => {
    const seen = new Set(pool.map((x) => x.id));
    for (const r of [0, 0.5, 0.99]) expect(nextStarter(pool, seen, () => r, 'a').id).not.toBe('a');
  });

  it('handles a one-prompt pool and rand() returning 1', () => {
    expect(nextStarter([pool[0]], new Set(['a']), () => 0.5, 'a').id).toBe('a');
    expect(nextStarter(pool, new Set(), () => 1).id).toBe('d');
  });

  it('throws on an empty pool', () => {
    expect(() => nextStarter([], new Set())).toThrow();
  });
});

describe('advanceStarter', () => {
  it('shows the whole pool once per round, for several rounds, with no back-to-back repeat', () => {
    const bank = promptsFor('all');
    const seen = new Set<string>();
    let current: string | undefined;
    let r = 0.123;
    const rand = () => (r = (r * 9.7 + 0.31) % 1);
    for (let round = 0; round < 5; round++) {
      const shown: string[] = [];
      for (let i = 0; i < bank.length; i++) {
        const next = advanceStarter(bank, seen, current, rand);
        expect(next.id).not.toBe(current);
        current = next.id;
        shown.push(next.id);
      }
      expect(new Set(shown).size).toBe(bank.length);
    }
  });

  it('keeps rounds per category, sharing one seen set with "all"', () => {
    const seen = new Set<string>();
    const food = promptsFor('food');
    const shown = food.map(() => advanceStarter(food, seen, undefined, () => 0).id);
    expect(new Set(shown).size).toBe(food.length);
    // "all" now skips the food prompts until its own round is complete.
    const next = advanceStarter(promptsFor('all'), seen, shown.at(-1), () => 0);
    expect(food.some((f) => f.id === next.id)).toBe(false);
  });
});

describe('promptsFor', () => {
  it('returns all prompts for "all" and one category by id', () => {
    const total = CONVERSATION_PROMPT_CATEGORIES.reduce((n, c) => n + c.prompts.length, 0);
    expect(promptsFor('all')).toHaveLength(total);
    const first = CONVERSATION_PROMPT_CATEGORIES[0];
    expect(promptsFor(first.id)).toEqual(first.prompts);
    expect(promptsFor('no-such-category')).toEqual([]);
  });

  it('has unique ids across the bank, so the seen set works across categories', () => {
    const ids = promptsFor('all').map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('toStarterLanguage', () => {
  it('accepts English/Korean in any case and en/ko', () => {
    expect(toStarterLanguage('English')).toBe('English');
    expect(toStarterLanguage(' korean ')).toBe('Korean');
    expect(toStarterLanguage('KO')).toBe('Korean');
    expect(toStarterLanguage('en')).toBe('English');
  });

  it('returns null for missing or unknown values', () => {
    for (const v of [undefined, null, '', 'Spanish', 42]) expect(toStarterLanguage(v)).toBeNull();
  });
});
