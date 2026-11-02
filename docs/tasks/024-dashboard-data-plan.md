# Task 024 plan — Connect the dashboard to backend data (frontend)

Status: **approved by the ticket owner (Daniel Lim), 2026-10-31: all recommendations (D1–D7) as written.** Implemented on `task/024-dashboard-data`.

Task: [024-dashboard-data.md](024-dashboard-data.md) · Jira D6KELE-24

## What the code does today (findings)

1. **`HomeDashboard.tsx` runs on the dev fixture only.** In dev it lazy-loads `dashboardFixture` and has two switches ("All card types", "Empty data"); production gets `undefined`, so every widget shows its empty state. The range is local state with a fake 600 ms delay. `onDismiss` resolves locally; `UpNextCard` gets no `onChanged`.
2. **The types live in `components/dashboard/types.ts`**, marked "temporary home until D6KELE-24 moves them into `api/dashboardApi.ts`". 19 dashboard files import from `./types`.
3. **No `api/dashboardApi.ts` yet.** The shared `http` client returns `response.data` and, on a 401 (other than `/api/auth/me` and `/api/login`), fires `auth:expired`, which `AuthContext` turns into the redirect to `/login?expired=1` (AC4 already handled).
4. **Endpoints on `main`:** `GET /api/dashboard/summary?range=` and `POST /api/dashboard/recommendations/:key/dismiss` are merged. `POST /api/dashboard/activity/read` is in **PR #26** (open): until it merges, marking read gets a 404.
5. **Widgets already do their own optimistic UI:** `RecommendationsSection` hides a dismissed card and restores it with a toast if `onDismiss` rejects (task 018). `ActivityFeed` (PR #27) dims at once and un-dims with a toast. `UpNextCard` calls `onChanged` after an Accept/Decline. So the page only needs to pass the API calls through.
6. **`TrendsChart`** takes `{ data, loading, range, onRangeChange }` and already copes with `data.range !== range` while the new range loads (task 011).
7. **On `main` the activity and quick-links slots are still placeholders.** `ActivityFeed` is in PR #27 and `QuickLinks` in PR #24, both open and both editing `HomeDashboard.tsx`.
8. **`visibilitychange` refreshes already exist** in `AuthContext` (session check) and `Schedule` (meetings), so a tab refresh pattern is established.
9. **The backend can't run on this machine** (no MySQL). Real-data checks need a teammate's DB or CI; I can check the wiring against a mock API that returns the fixture as JSON.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Branch base and merge order | (a) `main`; this PR merges **after** #26 and #27, and adds `onMarkRead` to `ActivityFeed` when it rebases onto them. (b) Stack on `task/023-activity-feed-widget` | **(a)**: the PR stays reviewable on its own. The `HomeDashboard.tsx` conflicts with #27 / #24 are small (one slot each). Until #27 merges, this PR wires everything except `onMarkRead` |
| D2 | Where the types live (the ticket asked for a separate small types PR first) | (a) One PR: move the types into `api/dashboardApi.ts` and make `components/dashboard/types.ts` a one-line re-export (`export type * from '@/api/dashboardApi'`), so the 19 imports don't change. (b) A separate small types PR first, then this one. (c) Move and rewrite all 19 imports | **(a)**: the separate PR was meant to unblock widget tickets, which have all merged or are in review, so it no longer buys anything. The re-export keeps the diff focused; a later cleanup can drop it |
| D3 | The fixture after this ticket | (a) Dev-only `?fixture=1` shows the full fixture with the existing "All card types" / "Empty data" switches; without it, real data. Production ignores the flag. (b) Delete the fixture and switches now | **(a)**: the ticket asks for a flag until the endpoints merge, and it's how we check the UI without a DB (finding 9). It goes when the team no longer needs it |
| D4 | First load fails (no data yet) | (a) Show the retry banner **instead of** the grid. (b) Banner above the grid, widgets in their empty states. (c) Banner above the grid, widgets in skeletons | **(a)**: empty states would tell a returning user "Play games to earn your first badge", which is wrong; skeletons would look like it's still loading. If a **refetch** fails while data is shown, keep the data and show the banner above it |
| D5 | Refetch on `visibilitychange` | (a) When the tab becomes visible, at most once every 30 s, silently (no skeletons). (b) Every time it becomes visible | **(a)**: covers "finish a game elsewhere" (AC5) without a request on every alt-tab. Coming back to `/home` inside the app remounts the page, so that path always loads fresh |
| D6 | Range change | (a) Refetch the whole summary with the new `range` (the contract has one endpoint); keep every section's current data; only `TrendsChart` gets `loading`. Ignore responses for a range the user has already left. (b) Add a trends-only endpoint | **(a)**: no contract change. The other sections come back too and are updated silently |
| D7 | `onChanged` (Accept/Decline in Up next) and other refetches | (a) Silent refetch: no skeletons, the banner only if it fails. (b) Full reload with skeletons | **(a)**: the widget already removed the row; the refetch just updates counts |

## Implementation details (my call, listed for the report)

- `api/dashboardApi.ts`: the contract types (exact copy of `types.ts`), and:
  - `getDashboardSummary(range)` → `http.get('/api/dashboard/summary', { params: { range } })`.
  - `dismissRecommendation(key)` → ``http.post(`/api/dashboard/recommendations/${encodeURIComponent(key)}/dismiss`)``, resolves `void`.
  - `markActivityRead(ids)` → `http.post('/api/dashboard/activity/read', { ids })`, resolves `void`.
- `components/dashboard/useDashboardSummary.ts`: `{ data, loading, refreshing, error, refetch }` — `loading` only until the first data arrives; `refreshing` during a range change or refetch. A request counter drops stale responses (fast range toggles, D6). A 401 isn't stored as `error` (the session handler redirects). The `visibilitychange` listener with the 30 s throttle (D5) lives here. In fixture mode (D3) it returns the fixture and does no requests.
- `HomeDashboard.tsx`: `const { data, loading, refreshing, error, refetch } = useDashboardSummary(range)`; widgets get `loading`; `TrendsChart` gets `loading || refreshing` only while the range differs from `data.trends.range`; `onDismiss={dismissRecommendation}`, `onChanged={refetch}`, `onMarkRead={markActivityRead}` (once #27 is in). The welcome heading adds `profile.firstName` when loaded ("Welcome back, Minji" / "다시 오신 것을 환영합니다, Minji님").
- Banner: `DashboardErrorBanner` with `onRetry={refetch}` and `retrying={refreshing}` (D4).
- `types.ts` becomes the re-export (D2). No widget, contract, backend or DB change. `.env.example` unchanged.

## Steps and tests

1. `dashboardApi.ts` + the types re-export (build must stay green: no import changes).
2. `useDashboardSummary` (+ fixture mode).
3. `HomeDashboard` wiring: data, range, dismiss, onChanged, banner, heading.
4. After #26/#27 merge: rebase, add `onMarkRead`.
5. Checks:
   - `npm run lint` and `npm run verify` in `GG/Frontend`.
   - Browser against a throwaway mock API (scratchpad, not committed) that serves the fixture as JSON and records requests: one summary request on load (AC1); range toggles hit `?range=` and only the chart shows loading, a fast double toggle shows the last range (AC2, D6); dismiss sends `…/say-hi%3A31/dismiss` (AC3); a 500 shows the banner instead of the grid and "Try again" recovers (AC4, D4); a 401 redirects to `/login?expired=1` (AC4); hiding and showing the tab refetches once within 30 s (D5); EN/KO at 360 px with no horizontal scroll.
   - **Real backend (needs a DB):** AC1, AC3 "stays hidden / dimmed after reload" and AC5 end to end. I'll list them in the PR for a reviewer with a local DB, as for PR #26.

## Risks

- **Merge order:** #26 (read endpoint) and #27 (feed) should merge before this PR; otherwise the feed's mark-read gets 404 and shows its toast.
- **Conflicts** in `HomeDashboard.tsx` with #24 (quick links) and #27 (activity): one slot each, resolved when rebasing.
- Real-data behavior can't be checked locally (finding 9).

## Changes during implementation

- **Fixture mode lives in `HomeDashboard`, not in the hook.** `useDashboardSummary(range, { enabled })` makes no requests when `enabled` is false; with `?fixture=1` (dev only) the page uses the fixture and its switches as before. Keeping the fixture out of the hook keeps it out of production code paths, and the hook stays about the API.
- **Step 4 (`onMarkRead`) waits for PR #27.** On `main` the activity slot is still a placeholder, so `markActivityRead` is exported but not yet passed. This PR stays a draft until #26 and #27 merge, then rebases and wires it.
- **Checked against a mock API** (scratchpad, not committed) serving the fixture as the summary: 23 checks covering AC1–AC4, D3–D7 and 360 px EN/KO. The production build was checked to contain no fixture data.
