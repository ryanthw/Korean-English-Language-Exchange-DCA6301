/**
 * Pure helpers for picking conversation starters from the shared bank (task 068, D6KELE-107).
 * Used by the video call's starter button (task 069). No React, no state: the caller keeps
 * the set of ids it has shown.
 */
import {
  CONVERSATION_PROMPT_CATEGORIES,
  type ConversationPrompt,
} from '@/app/constants/conversationPrompts';

export type StarterLanguage = 'English' | 'Korean';

/** The prompt's text in one language (the profile's `English` / `Korean` values). */
export function starterText(p: ConversationPrompt, lang: StarterLanguage): string {
  return lang === 'Korean' ? p.korean : p.english;
}

/** The last id added to the set (Sets keep insertion order), i.e. the starter shown now. */
function lastAdded(seen: ReadonlySet<string>): string | undefined {
  let last: string | undefined;
  for (const id of seen) last = id;
  return last;
}

function pick<T>(items: readonly T[], rand: () => number): T {
  const i = Math.min(items.length - 1, Math.max(0, Math.floor(rand() * items.length)));
  return items[i];
}

/**
 * A random prompt the caller hasn't shown yet. When every prompt in the pool has been seen, it
 * starts over with any prompt except the current one (the id added to `seen` last), so the same
 * starter never shows twice in a row. The caller should then reset `seen` to the returned id.
 * A pool of one returns that prompt. Throws on an empty pool.
 */
export function nextStarter(
  pool: ConversationPrompt[],
  seen: ReadonlySet<string>,
  rand: () => number = Math.random,
): ConversationPrompt {
  if (pool.length === 0) throw new Error('nextStarter: empty pool');
  const unseen = pool.filter((p) => !seen.has(p.id));
  if (unseen.length > 0) return pick(unseen, rand);
  const current = lastAdded(seen);
  const others = pool.filter((p) => p.id !== current);
  return pick(others.length > 0 ? others : pool, rand);
}

/** The prompts of one category, or of every category for `'all'`. An unknown id gives `[]`. */
export function promptsFor(categoryId: string | 'all'): ConversationPrompt[] {
  if (categoryId === 'all') return CONVERSATION_PROMPT_CATEGORIES.flatMap((c) => c.prompts);
  return CONVERSATION_PROMPT_CATEGORIES.find((c) => c.id === categoryId)?.prompts ?? [];
}
