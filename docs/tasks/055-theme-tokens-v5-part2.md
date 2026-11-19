# Task 055: Move v5 pages to theme tokens, part 2: schedule, games, postcards, calls and AI tools (D6KELE-91)

**Jira:** [D6KELE-91](https://dca-6301.atlassian.net/browse/D6KELE-91) (Task, 3 pts) · **Epic:** [D6KELE-85](https://dca-6301.atlassian.net/browse/D6KELE-85) UI Design · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 050 (D6KELE-86) · **Must land before:** task 057 (dark mode)

## Goal

Finish moving the v5 pages off hard-coded colors. Same approach as task 054.

## Context

These are the largest files. Color-class counts: Games 247, PostcardHub 117, Schedule 102, GamesProfile 40, AIAssistant 33, AgoraCall 28, Translator 24, ConversationPrompts 23, IncomingCallNotifier and others a handful each.

## Scope

**Files:** `Schedule.tsx`, `Games.tsx`, `GamesProfile.tsx`, `PostcardHub.tsx` (+ `lib/postcardAssets.ts` if it holds UI colors), `AgoraCall.tsx`, `IncomingCallNotifier.tsx`, `AIAssistant.tsx`, `Translator.tsx`, `ConversationPrompts.tsx`.

**How**
- Same mapping rules as task 054 (neutrals → semantic tokens, accents → task 050 families).
- **Games:** each game mode currently has its own gradient (`from-orange-50`, `from-blue-50`, `from-yellow-50`). Keep a distinct color per game, but take it from the accent families (soft version) so it works in dark mode.
- **Schedule:** availability-grid cell states (free / busy / selected / partner) become semantic tokens. They must stay distinguishable without color (pattern, icon or label).
- **PostcardHub:** postcard and stamp *artwork* can keep fixed colors (it's an image, not UI chrome). Only the surrounding UI moves to tokens. Note any artwork that looks wrong on a dark background for task 058.
- Light mode looks the same or better. Before and after screenshots in the PR.
- Because the files are large, splitting into one PR per file group is fine.

**Out of scope:** game logic, layout and clipping fixes (task 053), the dark-mode switcher (task 057).

## Acceptance criteria

1. The task 054 grep check passes for the listed files (justified exceptions only, e.g. postcard artwork).
2. Schedule cell states are distinguishable without color.
3. Adding `class="dark"` by hand makes these pages readable.
4. Games still play correctly (smoke-test each game mode once).
5. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

Task 054 · task 050 color guide in `docs/design/ui-spec.md`
