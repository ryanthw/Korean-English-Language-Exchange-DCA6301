# Task 072 — Show the level-up celebration and XP split on the tutor session summary

| | |
|---|---|
| Source | Jira **D6KELE-79** "Show the level-up celebration and XP split on the tutor session summary - [Frontend/Backend]". Follow-up from D6KELE-63 (PR #37) |
| Specs | [api.md](../api.md) → AI Tutor (`/end`), [research/tutor-scenarios.md](../research/tutor-scenarios.md) 5.1–5.2, [features/ai-tutor.md](../features/ai-tutor.md) Behavior 5 |
| Owner / reviewers | Owner: Davis Ryan. Reporter: Ryan Walker. Reviewers: TBD |
| Branch | `task/072-tutor-levelup-xp-split` |
| Plan | [072-tutor-levelup-xp-split-plan.md](072-tutor-levelup-xp-split-plan.md) |

## Why

The summary page (task 031 frontend, D6KELE-63) already has the UI for a level-up banner and an
"X XP from messages + Y XP session bonus" line, but neither can show:

1. `TutorSummary.tsx` shows the banner only from router state `{ levelUp: { from, to } }`. `TutorChat`'s
   End handler navigates without it, and `/end` returns no levels.
2. `summaryDisplay.ts` reads `summary.stats.bonusXp`, which `/end` never writes.

## Scope

- `/end` returns `levelBefore` / `levelAfter` for a completed session (option (b) in the ticket,
  computed over the whole session's XP), and the recap gets `stats.bonusXp`. api.md and the recap spec
  are updated.
- `TutorChat` passes `{ levelUp }` to the summary when the level went up. `TutorSummary` shows the banner
  once.
- `api/tutor.ts` types `stats.bonusXp` and the new `/end` fields.

**Out of scope:** level-up feedback from per-message XP while chatting, other XP sources (games), a
frontend test runner.

## Acceptance criteria (from the ticket)

1. Ending a session that crosses a level shows the banner once. It doesn't show on a reopen from history.
2. A 5+ message session shows the split. A shorter one shows only the total.
3. EN/KO at 360 px. FE and BE checks.
