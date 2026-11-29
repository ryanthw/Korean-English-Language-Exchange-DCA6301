# Task 068: Conversation starter bank shared by Chat and video calls (D6KELE-107)

**Jira:** [D6KELE-107](https://dca-6301.atlassian.net/browse/D6KELE-107) (Task, 3 pts) · **Epic:** [D6KELE-97](https://dca-6301.atlassian.net/browse/D6KELE-97) Conversation Starters · **Sprint:** 3 · **Owner:** unassigned · **Blocks:** task 069

## Goal

One reviewed, pre-generated bank of conversation starters, used by the video call (task 069) and by Chat.

## Team decisions (Ryan, 2026-11-19)

1. **Pre-generated bank, no LLM calls at runtime.** The starters are frontend constants. No backend, schema or API work.
2. **The video call shows the starter in the user's native language only** (task 069).

## Context

`src/app/constants/conversationPrompts.ts` has 21 bilingual prompts in categories (`{ id, english, korean, emoji }`). It's used by `components/ConversationPrompts.tsx` in `Chat.tsx`. Video calls (`AgoraCall.tsx`) have no prompts.

## Scope

- **Data:** move the bank to `src/app/constants/conversationStarters.json`, so a Node script can validate it. Keep a typed wrapper in `conversationPrompts.ts` that exports the same `CONVERSATION_PROMPT_CATEGORIES` shape, so Chat keeps working unchanged:

  ```ts
  interface ConversationPrompt { id: string; english: string; korean: string; emoji: string }
  interface ConversationPromptCategory { id: string; labelEn: string; labelKo: string; emoji: string; prompts: ConversationPrompt[] }
  ```

- **Content:** about 80–100 starters across 8–10 categories:
  - the existing icebreakers, hobbies and food;
  - plus travel, daily life, culture and holidays, language learning, movies/music/K-content, school/work, and "would you rather".
  - Keep the existing 21 ids, so nothing references a missing prompt.
- **Writing rules** (in the file header and the plan):
  - open-ended (not yes/no);
  - suitable for two people who just met;
  - ≤ 120 characters per language;
  - natural, polite Korean (해요체);
  - no politics, religion, dating/romance, money, or questions asking for personal data (address, school name, phone…).
- **How it's generated:** drafting may be LLM-assisted **once, offline, during development**. Every line is reviewed by a team member, and the Korean by Dr. Kim before release. Nothing is generated at runtime.
- **Picker helper** `src/app/lib/conversationStarters.ts` (pure):

  ```ts
  type StarterLanguage = 'English' | 'Korean';
  export function starterText(p: ConversationPrompt, lang: StarterLanguage): string           // english | korean
  export function nextStarter(pool: ConversationPrompt[], seen: ReadonlySet<string>, rand = Math.random): ConversationPrompt
  // random from the not-yet-seen prompts; when all have been seen, starts over (excluding the current one)
  export function promptsFor(categoryId: string | 'all'): ConversationPrompt[]
  ```

- **Validation script** `scripts/check-starters.mjs` + `npm run check:starters` (same pattern as `check:contrast`, task 050). It checks:
  - unique ids;
  - both languages non-empty;
  - ≤ 120 chars;
  - known category ids;
  - an emoji present;
  - no duplicate text.

**Out of scope:** the video call UI (task 069), and changing how Chat shows prompts.

## Acceptance criteria

1. The bank has ≥ 80 starters in ≥ 8 categories, and `npm run check:starters` passes.
2. The Chat prompt panel works as before (spot-check in English and Korean).
3. The Korean copy is sent to Dr. Kim, and the review is tracked in the PR.
4. `cd GG/Frontend && npm run lint && npm run verify` pass (no new type errors). No new libraries.

## Refs

`src/app/constants/conversationPrompts.ts` · `components/ConversationPrompts.tsx` · `components/Chat.tsx` · `scripts/check-contrast.mjs`
