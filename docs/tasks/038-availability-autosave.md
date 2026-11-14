# Task 038 — Calls & meetings: no availability save on load, no wipe on load failure (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-69** "Calls & meetings saves availability on page load and can wipe it if loading fails - Frontend" (Bug, High). Found in the D6KELE-54 production smoke test (2026-11-04); inherited v5 behaviour |
| Specs | [design/ui-spec.md](../design/ui-spec.md) (bilingual UI, reuse `components/ui/*`), [api.md](../api.md) (`PUT /api/v1/users/:id/availability` replaces all slots) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: TBD |
| Branch | `task/038-availability-autosave` |
| Plan | [038-availability-autosave-plan.md](038-availability-autosave-plan.md) |

## Why

Opening `/schedule` sends `PUT /api/v1/users/:id/availability` with no click: the autosave effect in `GG/Frontend/src/app/components/Schedule.tsx` fires once loading finishes. After a successful load, that's a wasted write. If the load **fails**, the grid is still empty when loading ends, so the effect PUTs an empty list and **deletes all of the user's availability**. Availability feeds matching (D6KELE-30) and scheduling.

## Scope

**In scope:** `Schedule.tsx`'s availability load and autosave; an error state with Retry when the load fails.

**Out of scope:** the availability API, the grid UI, the friend's-availability view in the scheduling modal.

## Acceptance criteria (from the ticket)

1. Opening Calls & meetings without changing anything sends **no** `PUT …/availability`.
2. If `GET …/availability` fails, no PUT is sent, the saved slots are unchanged after a reload, and the page shows the error with a retry.
3. Editing the grid still autosaves (one PUT about 600 ms after the last change).
4. EN/KO strings through `t()`, 360 px OK.
5. `cd GG/Frontend && npm run lint && npm run verify` pass.
