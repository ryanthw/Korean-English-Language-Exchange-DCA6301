# Task 024 — Connect the dashboard to backend data (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-24** "Connect dashboard to backend data - Frontend" (Epic D6KELE-4). Description written for D6KELE-43 (2026-10-23), updated for D6KELE-47 / PR #8 (2026-10-25) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (types, Endpoints, Frontend rules: `dashboardApi.ts`, `useDashboardSummary`, Error banner), [api.md](../api.md), [ui-spec.md](../ui-spec.md) |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: Ryan Walker, Davis Ryan |
| Branch | `task/024-dashboard-data` |
| Plan | [024-dashboard-data-plan.md](024-dashboard-data-plan.md) |
| Depends on | D6KELE-10 (page, merged). Endpoints: summary (D6KELE-19, merged), dismiss (D6KELE-47, merged), read (D6KELE-49, PR #26 open). Widgets: activity feed (D6KELE-50, PR #27 open), quick links (D6KELE-17, PR #24 open) |

## Why

Every dashboard widget is built, but the page still shows sample data in dev and nothing in production. This connects the page to `GET /api/dashboard/summary` and wires the dashboard's actions (range, dismiss, mark read, accept/decline refresh), so real users see their own progress.

## Scope

**In scope**

1. `src/api/dashboardApi.ts`: the contract's types (exact copy) + `getDashboardSummary(range)`, `dismissRecommendation(key)`, `markActivityRead(ids)` through the shared `http` client.
   - `dismissRecommendation(key)` URL-encodes the key (`say-hi:31` → `say-hi%3A31`); it takes the raw key `RecommendationsSection` passes to `onDismiss`. 204 with no body (don't parse JSON); no request body.
2. `useDashboardSummary(range)` → `{ data, loading, error, refetch }`. A range change refetches and keeps the current data visible (only the trends chart shows loading).
3. `HomeDashboard`: swap the fixture for the hook; pass each section + `loading` to its widget; wire `onRangeChange`, `onDismiss`, `onMarkRead` and `onChanged` (refetch). After a dismiss, don't refetch just for recommendations.
4. Refetch when the user comes back to the tab (`visibilitychange`), so finishing a game elsewhere updates recommendations (IP US2 AC5).
5. Error → D6KELE-18's retry banner (`DashboardErrorBanner`).
6. Until the endpoints merge, keep the fixture behind a dev-only flag (e.g. `?fixture=1`) so the page still works.

**Out of scope**

- Widget internals, backend, auth handling (the shared `http` client's session-expired handler from task 001a already redirects on 401).

## Acceptance criteria (from the ticket)

1. Logging in → one `GET /api/dashboard/summary` request (check DevTools), all widgets fill.
2. Toggling 7d/30d/all changes only the trends chart, without a full-page skeleton.
3. Dismiss hides the card immediately and it stays hidden after reload. Marking items read dims them after reload. DevTools shows the dismiss request with the encoded key (e.g. `.../recommendations/say-hi%3A31/dismiss` → 204).
4. 401 follows the existing session-expired handling (redirect to login). Other errors show the retry banner.
5. Finish a game, return to `/home` → "Play a game today" is gone.
6. FE checks: `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
