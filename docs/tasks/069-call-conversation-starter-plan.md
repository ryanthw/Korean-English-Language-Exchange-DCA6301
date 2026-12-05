# Plan: Task 069, Conversation starter button and pop-up in video calls (D6KELE-108)

**Status:** approved by the ticket owner (2026-11-29) and implemented; see "Results" below.

## Context

- Task 068 (D6KELE-107: the 80–100 starter bank, JSON + `check:starters`) isn't built yet. With the owner's approval (option A), this task adds only 068's **picker helpers** (`src/app/lib/conversationStarters.ts`, same signatures as in the 068 task file), working on today's bank in `constants/conversationPrompts.ts` (20 prompts, 5 categories). When 068 replaces the bank behind `CONVERSATION_PROMPT_CATEGORIES`, the call needs no changes. 068 then only adds the content, the JSON and the check script.
- `AgoraCall` attaches each remote video through an inline `ref` callback that calls `videoTrack.play()` on every render, so the button must never re-render it.

## Files

| File | What |
|---|---|
| `src/app/lib/conversationStarters.ts` (new) | `starterText`, `nextStarter` (068 signature + an optional `current`), `promptsFor`, plus `poolExhausted`, `advanceStarter` (one "Another one" step) and `toStarterLanguage` |
| `src/app/lib/conversationStarters.test.ts` (new) | Vitest: language text, no repeats within a round over 5 rounds, no back-to-back repeat, per-category rounds, empty/one-prompt pools, language normalization |
| `src/app/components/call/useNativeLanguage.ts` (new) | Reads `native_language` once per user (`fetchUserProfilePayload`); UI language while loading or when missing/unknown |
| `src/app/components/call/ConversationStarterButton.tsx` (new) | `memo`, no props: icon button + tooltip, Radix Popover with the starter, "Another one", topic chips (ToggleGroup) and Close |
| `src/app/components/AgoraCall.tsx` | Import + `<ConversationStarterButton />` after "Restart camera" (the only change) |

## Behavior decisions (small, reversible)

- **Rounds:** one `seen` set per call (a ref), shared by all topics. Every starter in the current pool is shown once per round. The first pick of a new round is never the starter on screen. Picking a topic chip shows a starter from it straight away; clicking the active chip again does nothing.
- **Language:** `English`/`Korean` in any case, or `en`/`ko`. Anything else, or a failed profile read, uses the UI language. The text has `lang="en"`/`lang="ko"`. Only the native-language text is shown.
- **Pop-up:** `side="bottom"` with `collisionPadding={16}`, width `min(20rem, 100vw − 2rem)`. Radix flips it above the controls when there's no room below (see "Open question").
- **Accessibility:** the starter is in an `aria-live="polite"`, `aria-atomic` region; the button has an accessible name and tooltip; Esc closes it and focus returns to the button (Radix).
- **Motion:** the text re-mounts in `FadeIn` on each pick (opacity only, instant with reduced motion via `useMotionSafe`).
- **Privacy:** no requests besides the one profile read; nothing goes to the partner or the server.

## Korean copy for Dr. Kim

| English | 한국어 |
|---|---|
| Conversation starter | 대화 주제 |
| Another one | 다른 주제 |
| Topic | 주제 |
| All | 전체 |
| Close | 닫기 |

(Category labels and starters come from the existing bank, unchanged.)

## Results (2026-11-29)

**Checks:**

- `npm run lint`: pass.
- `npx vitest run`: 93 tests pass (12 new).
- `npm run verify`: the build passes. `tsc` reports 63 errors, identical (file + code) to `origin/main`. The 7 in `AgoraCall.tsx` were already there.

**Browser:** Chrome against a throwaway fake API (not committed: auth/me and a profile with a switchable `native_language`; the Agora token call fails on purpose, since there are no Agora keys locally). The page ran in a same-origin iframe with camera and microphone blocked, so the call page shows its controls without a permission prompt. A temporary `console.count` in `AgoraCall` (removed before commit) counted its renders.

| Case | Result |
|---|---|
| AC1: native Korean + English UI → Korean (`lang="ko"`); native English + Korean UI → English (`lang="en"`) | ✅ |
| AC1: no native language → follows the UI language (both ways) | ✅ |
| AC2: open, "Another one" × 60, a topic chip, close → **0** `AgoraCall` re-renders | ✅ (render count) |
| AC3: "All" → 3 rounds of 20, each round all 20 distinct; no back-to-back repeat | ✅ |
| AC3: a topic of 4 → 4 distinct, then starts over | ✅ |
| AC4: keyboard only: Enter opens, Tab → "Another one" + Enter, Tab → chips, arrows + Space select, Esc closes, focus back on the button | ✅ |
| 360 px, English and Korean: pop-up inside the viewport, chips wrap, no horizontal scroll | ✅ |
| Starter in an `aria-live="polite"` region | ✅ |

**Not checked:**

- **AC2 in a real call** (local and remote video keep playing, no Agora re-join in the console): there are no Agora keys locally. The render count shows `AgoraCall` doesn't re-render, which is what would restart the video, but a two-person call still needs to be checked.
- **Reduced motion with the OS setting on:** couldn't be switched from the test browser. The text only animates through `FadeIn` (`useMotionSafe`); the popover's own open animation comes from `ui/popover`, as everywhere else in the app.

## Open question

- **Pop-up position vs. "doesn't cover the remote video":** with the bottom nav, there's almost never room below the controls, so the pop-up opens above them and overlaps the lower part of the video cards (at 360 px, the remote card) while it's open. Meeting the ticket fully would need a layout change in `AgoraCall` (the ticket allows only the one-line render), so this is left for the team to decide.
