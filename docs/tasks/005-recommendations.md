# Task 005 — Dashboard recommendations and dismissals (backend)

| | |
|---|---|
| Source | Jira **D6KELE-47** "Recommendation rules and dismiss endpoint - Backend" (Epic D6KELE-5, Sprint 1). Iteration Plan Feature 3 US2 AC1–6 |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) (Recommendation rules; Integration contract → Recommendation keys and params, Endpoints, Backend services, Definitions), [data-model.md](../data-model.md) (`RecommendationDismissal`), [api.md](../api.md) (dashboard), [security.md](../security.md) |
| Owner / reviewers | Owner: Ryan Walker. Affected: Brock Stoller (D6KELE-48 renders the cards), Davis Ryan (D6KELE-19 calls `getRecommendations` from `getSummary`; D6KELE-44 produces `milestones`) |
| Branch | `task/005-recommendations` |
| Plan | [005-recommendations-plan.md](005-recommendations-plan.md) (agent-proposed; Q1–Q4 decided by the owner 2026-10-25) |
| Depends on | PR #4 (`UserDailyActivity`, `localDate.js`), merged. Task 001a (`Session`), merged. Section inputs come from the contract types, so this task is built and tested against fixture objects without waiting for D6KELE-19/21/23/44 |

## Why

The dashboard's "For you" section (IP US2) suggests the next useful thing to do. The suggestions come from fixed rules over data the summary already loads, plus a few extra queries. Dismissing a card hides it for 24 h on every device, so dismissals live in MySQL.

## Scope

**In scope** (from the ticket)

1. Migration `26create-RecommendationDismissal.cjs` (number reserved, with `down`), model, `database/schema.mysql.sql`. Composite PK (`userId`, `recKey` VARCHAR(100)), `dismissedUntil` DATETIME, FK → `useraccount` CASCADE, utf8mb4.
2. `config/game-runtime.json` → `dashboard` block with the keys and defaults in the contract, read through `gameConfig.js`.
3. `src/Service/recommendationService.js` → `getRecommendations(userId, sections, { at })`, all 9 rules with the exact `reasonKey`/`key`/`params`/`route` from the contract. Rule logic as a pure `buildRecommendations(facts, config, now)`.
4. `POST /api/dashboard/recommendations/:key/dismiss` → 204, upserting `dismissedUntil = now + dismissHours`. 400 if `key` is empty or > 100 chars.
5. Replace the `recommendations` stub in `getSummary` (see plan Q3: `getSummary` doesn't exist yet).
6. Tests in `GG/Backend/test/`, in the same commit as the code.

**Out of scope:** UI (D6KELE-48), AI-generated recommendations, caching.

## Acceptance criteria (from the ticket)

1. Unit tests: one test per rule firing and not firing. Ranking puts meeting/streak/online first (IP US2 AC3). 3–5 cards when enough rules apply.
2. Dismissing `say-hi:31` hides it for 24 h on every device (DB-backed). It returns after `dismissedUntil`.
3. Finishing a game, then reloading the summary, removes `play-today` (IP US2 AC5).
4. No names other than `firstName` in `params`. Thresholds come from config.
5. Migration up/down works on a fresh DB.
6. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings.
