import {
  CONVERSATION_PROMPT_CATEGORIES,
  type ConversationPrompt,
  type ConversationPromptCategory,
} from '../constants/conversationPrompts';

// Picker helpers for conversation starters (signatures from task 068, D6KELE-107). Pure: no React,
// no network. They read CONVERSATION_PROMPT_CATEGORIES, so when task 068 replaces the bank, these
// and the video call (task 069) keep working unchanged.

export type StarterLanguage = 'English' | 'Korean';

/** The prompt's text in one language. */
export function starterText(p: ConversationPrompt, lang: StarterLanguage): string {
  return lang === 'Korean' ? p.korean : p.english;
}

/**
 * A random prompt from `pool` that isn't in `seen`. When every prompt in the pool has been seen, it
 * starts over, picking from the whole pool except `current` (so the same starter never shows twice
 * in a row). The caller keeps `seen` and decides when to clear it.
 */
export function nextStarter(
  pool: ConversationPrompt[],
  seen: ReadonlySet<string>,
  rand: () => number = Math.random,
  current?: string,
): ConversationPrompt {
  if (pool.length === 0) throw new Error('nextStarter: empty pool');
  let candidates = pool.filter((p) => !seen.has(p.id));
  if (candidates.length === 0) {
    candidates = pool.length > 1 ? pool.filter((p) => p.id !== current) : pool;
  }
  const i = Math.min(Math.floor(rand() * candidates.length), candidates.length - 1);
  return candidates[i];
}

/** Every prompt in one category, or in all of them. An unknown id returns an empty list. */
export function promptsFor(
  categoryId: string | 'all',
  categories: ConversationPromptCategory[] = CONVERSATION_PROMPT_CATEGORIES,
): ConversationPrompt[] {
  if (categoryId === 'all') return categories.flatMap((c) => c.prompts);
  return categories.find((c) => c.id === categoryId)?.prompts ?? [];
}

/** True when every prompt in `pool` is in `seen` (time to start the pool over). */
export function poolExhausted(pool: ConversationPrompt[], seen: ReadonlySet<string>): boolean {
  return pool.every((p) => seen.has(p.id));
}

/**
 * The call UI's "Another one": picks the next starter from `pool` and records it in `seen` (mutated).
 * Every starter in the pool is shown once per round. When a round ends, the next pick starts a new
 * round (the pool's marks are cleared) and is never the starter currently on screen.
 */
export function advanceStarter(
  pool: ConversationPrompt[],
  seen: Set<string>,
  current?: string,
  rand: () => number = Math.random,
): ConversationPrompt {
  const exhausted = poolExhausted(pool, seen);
  const next = nextStarter(pool, seen, rand, current);
  if (exhausted) for (const p of pool) seen.delete(p.id);
  seen.add(next.id);
  return next;
}

/**
 * A profile's `native_language` as a starter language: "English"/"Korean" in any case, or "en"/"ko".
 * Anything else (missing, empty, another language) → null, so the caller can fall back.
 */
export function toStarterLanguage(value: unknown): StarterLanguage | null {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (v === 'english' || v === 'en') return 'English';
  if (v === 'korean' || v === 'ko') return 'Korean';
  return null;
}
