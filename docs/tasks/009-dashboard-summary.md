# Task 009 — Dashboard summary endpoint and profile section (backend)

| | |
|---|---|
| Source | Jira **D6KELE-19** "Create dashboard data API - Backend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC7. Description updated for D6KELE-47 / PR #8 (2026-10-25) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (ticket map, response types, endpoints, backend services, empty shapes), [api.md](../api.md), [security.md](../security.md) (identity from the session, public fields), [development.md](../development.md) → "Writing tests" |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: the owners of D6KELE-47 (recommendations), D6KELE-23 (upcoming), D6KELE-22 (progress) and D6KELE-24 (frontend data wiring) |
| Branch | `task/009-dashboard-summary` |
| Plan | [009-dashboard-summary-plan.md](009-dashboard-summary-plan.md) |
| Depends on | Task 001a (merged): `requireAuth`, `req.user.id`. D6KELE-22 (PR #4, merged): `progressService`. D6KELE-47 (PR #8, merged): `dashboardRoutes.js`, `homeDashboardController.js`, `getRecommendations`. D6KELE-23 (PR #10, merged): `getUpcoming`. **Not built yet:** `streak` (D6KELE-21), `social` + `milestones` (D6KELE-44), `activity` (D6KELE-49): stubbed |

## Why

The Home Dashboard loads everything in **one request** (IP US1 AC7, ≤ 2 s). This task adds that endpoint, `GET /api/dashboard/summary`, plus the `profile` section it alone owns, and assembles the sections the other tickets build. A section that fails must not take the dashboard down.

## Scope

**In scope**

1. **`GET /api/dashboard/summary?range=7d|30d|all`** in the existing `dashboardRoutes.js` + `homeDashboardController.js` (don't create them again or mount a second router). Identity only from `req.user.id`. Any other `range` → `30d`. `requireAuth` and the origin check already come from `app.js`.
2. **`dashboardService.js`** (existing v5 file, add to it): `getSummary(userId, { range, at })`, `getProfileSummary(userId)`, `EMPTY_SECTIONS`.
   - `getSummary` runs the independent sections in parallel, then passes the finished `{ profile, learning, streak, social, milestones, upcoming }` to `getRecommendations(userId, sections, { at })` with the same `at`. Its cards are used as returned (no filtering or re-sorting).
   - A section that throws is logged and replaced by its empty shape; the request still returns 200. That includes a throwing `getRecommendations` → `[]`.
   - Wired: `profile`, `learning`, `trends`, `upcoming`, `recommendations`. Stubbed (empty shape) until their tickets merge: `streak`, `social`, `milestones`, `activity`.
3. **`getProfileSummary(userId)`**: `useraccount.firstName/profileImage` + `UserProfile.native_language/target_language/target_language_proficiency`; `profileComplete` is false when there's no `UserProfile` row or no `target_language`. One or two queries, never more.
4. **Load check (IP US1 AC7):** dev-only seed script `GG/Backend/scripts/seed-dashboard-load.cjs` (≥ 1,000 users, ≥ 50,000 completed `GameSession` rows, a few friends, messages and meetings each, plus `Session`, quest and drill rows for the recommendation queries). Synthetic data only; refuses to run when `NODE_ENV=production`. Measure the endpoint on the seeded DB and record the result in the PR.
5. **Dates in raw SQL** use `bind`, not `replacements` (PR #8 finding: replacements format dates in the process's local zone).
6. **The v5 `GET /api/v1/dashboard/:userId`** route: remove it only if nothing in the frontend calls it (plan D3).

**Out of scope**

- Section logic owned by other tickets (streak, social, milestones, activity, upcoming, recommendations) and the frontend. The dismiss endpoint is done (PR #8).

## Acceptance criteria (from the ticket)

1. Logged out → 401 `{ code: "UNAUTHENTICATED" }`. Logged in → 200 with every key of `DashboardSummary`, each section matching the contract types (tested against the empty shape for a brand-new user).
2. `?range=7d` → 7 trend points; `?range=bogus` → 30.
3. The response never includes email, password, age or any field outside the contract (a test asserts the key sets).
4. A section that throws doesn't fail the request (unit test with a throwing stub, including a throwing `getRecommendations` → `recommendations: []`).
5. User A's request never includes user B's data (HTTP test with two users).
6. ≤ 2 s on the seed DB once all sections are wired (measured and reported in the PR).
7. End to end through the summary: after `POST /api/dashboard/recommendations/play-today/dismiss`, the next `GET /summary` has no `play-today` card. After finishing a game, the next `GET /summary` has no `play-today` card (IP US2 AC5).
8. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests ship in the same commit as the code.
