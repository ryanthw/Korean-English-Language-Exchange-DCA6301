# Task 006 plan — Home Dashboard layout and fixtures (frontend)

Status: **agent-proposed; approved by the ticket owner, Daniel Lim, 2026-10-25 (D1–D6 as recommended). D3's grid is still to be checked against the Figma prototype, and the placeholder copy is open to change in review.**

Task: [006-dashboard-layout.md](006-dashboard-layout.md) · Jira D6KELE-10

## What the code does today (findings)

1. **`/home` renders the v5 link cards.** `routes.tsx:35` → `DashboardHome` (`components/DashboardHome.tsx`, static links, raw Tailwind colours). `routes.tsx` is its only caller.
2. **Login already lands on `/home`.** `Login.tsx:49`, `CreateProfile.tsx:183` and `IndexRedirect.tsx` all `navigate('/home')`, and `AppShell.tsx:231` has the Home nav item. AC1 needs only the route change, no redirect work.
3. **No dashboard frontend on `main`.** `components/dashboard/` and `api/dashboardApi.ts` don't exist. Open branches that touch the folder:
   - `task/004-learning-stats-card` (D6KELE-13, Ryan) adds `LearningStatsCard.tsx`, `LevelProgressBar.tsx`, `learningStats.ts` and `DashboardEmptyState.tsx`, and declares `LearningStats` **inside** `LearningStatsCard.tsx` (its plan D1). No file overlaps with this task.
   - `task/005-recommendations` (D6KELE-47, backend) adds rules to the contract: one card per rule, fill to 3, rule 7/8 details. The response types are unchanged.
4. **Contract quirks the fixture has to respect:**
   - `xpPerLevel` = `xpForLevel(level)` = `level × 500` (api.md, task 003 D3). A level 3 user has `xpPerLevel: 1500`, not the `500` in api.md's example.
   - The empty `trends` is "30 zero points, one per day, ending today", and meetings are "next 7 days". Both depend on today's date (D2).
   - `pending.items` lists friend requests, challenges and team invites only; `callInvites` is a count with no items.
5. **Layout shell:** `AppShell.tsx:300` wraps the page in `<main className="flex-1 min-h-0 overflow-y-auto">`, so the page brings its own padding and max width.
6. **Theme tokens** (`styles/theme.css`): `bg-card`, `text-muted-foreground`, `bg-muted`, `border` etc. `components/ui/card.tsx` provides `Card`, `CardHeader`, `CardTitle`, `CardContent`.
7. **The Figma prototype** (ui-spec.md) can't be opened by the agent. The desktop grid below is a proposal to check against it (D3).
8. Unrelated, not fixed: api.md:97 says to delete the v5 `GET /api/v1/dashboard/:userId` once `/home` is replaced. It's backend, so it's out of scope here. Follow-up ticket.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Where do the contract types live until D6KELE-24 merges? | (a) `components/dashboard/types.ts`, all contract types copied exactly. D6KELE-24 moves them into `api/dashboardApi.ts` and turns `types.ts` into a re-export (or deletes it and updates imports). (b) Declare them in `dashboardFixture.ts` | **(a)**: widgets import types without importing fixture data, and there's one file for D6KELE-24 to move. Tell Ryan (task 004) to import `LearningStats` from it instead of declaring it locally |
| D2 | Fixture dates (trend points, meetings, `createdAt`) | (a) Computed from today when the module loads, with a small local helper (no date library). (b) Fixed dates | **(a)**: the contract says trends end today and meetings fall in the next 7 days. Fixed dates would show past meetings and a stale chart as soon as the week passes |
| D3 | Desktop / tablet grid (client-visible) | See "Layout" below. Or: follow a different arrangement from the Figma | **The layout below**, unless the Figma shows otherwise. Owner checks it against the prototype |
| D4 | Dev-only empty-fixture toggle | (a) A small `Switch` "Empty data / 빈 데이터" at the top of the page, rendered only when `import.meta.env.DEV`. (b) `?fixture=empty` URL parameter, DEV only | **(a)**: easy for widget owners to find. It's removed from production builds and deleted by D6KELE-24 |
| D5 | `DashboardHome.tsx` | (a) Delete it, route `/home` straight to `HomeDashboard`. (b) Keep it as a one-line wrapper | **(a)**: `routes.tsx` is its only caller. The task 004 harness that mounts things in it is uncommitted |
| D6 | Branches and PRs | The ticket asks for the fixture as its own small PR first | **PR 1** from `task/006-dashboard-layout`: this task's docs + `types.ts` + `dashboardFixture.ts`. **PR 2** from `task/006b-dashboard-layout` (off `main` after PR 1 merges): `HomeDashboard.tsx`, route change, delete `DashboardHome.tsx` |

## Layout (D3)

Page: `mx-auto w-full max-w-6xl p-4 sm:p-6`, page heading "Welcome back" / "다시 오신 것을 환영합니다" (the v5 page's strings). **Changed in implementation (2026-10-26):** the plan had "Welcome back, {firstName}", but with fixture data every real user would see the fixture's name. D6KELE-24 adds the name from `summary.profile` once the data is real. CSS grid with `gap-4`, `min-w-0` on every slot (no horizontal overflow from long names).

| Row (order from the ticket) | < 768 px | 768–1023 px (`md`, 2 cols) | ≥ 1024 px (`lg`, 3 cols) |
|---|---|---|---|
| "For you" recommendations | 1 col | span 2 | span 3 |
| Profile summary · Streak · Learning stats | stacked | profile span 2; streak + learning side by side | one each |
| Trends | 1 col | span 2 | span 3 |
| Social stats · Milestones | stacked | one each | social 1, milestones span 2 |
| Up next | 1 col | span 2 | span 3 |
| Activity feed | 1 col | span 2 | span 3 |
| Quick links | 1 col | span 2 | span 3 |

## Slots and placeholders

Each slot is the widget's final element with the contract's props. Until the widget's ticket merges, `HomeDashboard` renders a placeholder instead:

```tsx
// Replaced by <StreakCard data={summary.streak} loading={loading} /> when D6KELE-11 merges
<WidgetPlaceholder title={t('Streak', '연속 학습')} />
```

`WidgetPlaceholder` is a private component in `HomeDashboard.tsx`: `Card` + `CardHeader`/`CardTitle` with the bilingual title and a muted "Coming soon" / "준비 중" line, with a fixed `min-h` so the page doesn't jump when the real widget replaces it.

| Slot | Widget (ticket) | Props `HomeDashboard` will pass | Placeholder title (EN / KO draft) |
|---|---|---|---|
| For you | `RecommendationsSection` (D6KELE-48) | `data={summary.recommendations}`, `onDismiss` | For you / 추천 |
| Profile | `ProfileSummaryCard` (D6KELE-16) | `data={summary.profile}` | Your profile / 내 프로필 |
| Streak | `StreakCard` (D6KELE-11) | `data={summary.streak}` | Streak / 연속 학습 |
| Learning | `LearningStatsCard` (D6KELE-13) | `data={summary.learning}` | Learning stats / 학습 통계 |
| Trends | `TrendsChart` (D6KELE-45) | `data={summary.trends}`, `range`, `onRangeChange` | Trends / 학습 추이 |
| Social | `SocialStatsCard` (D6KELE-46) | `data={summary.social}` | Social stats / 소셜 통계 |
| Milestones | `MilestonesCard` (D6KELE-46) | `data={summary.milestones}` | Milestones / 마일스톤 |
| Up next | `UpNextCard` (D6KELE-14) | `data={summary.upcoming}`, `onChanged` | Up next / 다음 일정 |
| Activity | `ActivityFeed` (D6KELE-50) | `data={summary.activity}`, `onMarkRead` | Activity / 활동 |
| Quick links | `QuickLinks` (D6KELE-17) | none | Quick links / 바로 가기 |

**Fixture in dev builds only (PR #9 review, owner decision 2026-10-26).** `HomeDashboard` loads `dashboardFixture.ts` with a dynamic `import()` inside `if (import.meta.env.DEV)`, and passes `undefined` otherwise. Production builds don't contain the fixture, and until D6KELE-24 every widget there gets no data and shows its empty state, so real users never see sample stats. (A plain static import isn't enough: Rollup dropped the fixture objects but kept the sample users and the date code.) Checked with `npm run build`: no fixture strings or chunk in `build/assets`.

Each placeholder already receives its section (`data={summary?.streak}`), so a widget PR swaps the component and adds its other props. **Changed in implementation (2026-10-25):** `HomeDashboard` doesn't declare `range` state or no-op `onDismiss` / `onMarkRead` / `onChanged` yet, because unused values would add ESLint warnings. The widget that first needs one adds it (`range` with D6KELE-45 or D6KELE-24, a no-op callback until D6KELE-24 implements it). Each slot has a comment naming its widget, ticket and props. `loading` is always `false` with the fixture.

## Fixtures (PR 1)

`dashboardFixture.ts` exports both fixtures typed as `DashboardSummary` (`satisfies` is not used, so the type is checked exactly). Data is synthetic (no names from the sample DB).

- **`dashboardFixture`**: a level 3 learner, e.g. `learning: { wordsLearned: 86, gamesPlayed: 42, xp: 240, level: 3, xpIntoLevel: 240, xpPerLevel: 1500, avgPronunciationScore: 78 }`; profile complete (EN native, KO target, intermediate); streak 5, practiced today; 30 daily trend points ending today with a mix of zero and non-zero days; 3 friends with a most-active partner; 2 recent badges and 2 next badges; 2 meetings in the next 7 days; pending counts with matching items (1 friend request, 1 challenge, 1 team invite) plus 1 call invite count; 4 recommendations whose keys/params follow the contract table (`meetingSoon`, `sayHi`, `badgeClose`, `questActive`, one per rule); 6 activity items covering several types, some read, one system event with `actor: null`.
- **`emptyDashboardFixture`**: exactly the contract's empty shapes, `firstName` a sample name, 30 zero points ending today.
- A private helper builds `YYYY-MM-DD` dates and ISO timestamps relative to now (D2). Local dates use the browser's time zone (the fixture has no user time zone).

## Files

| File | PR | Change |
|---|---|---|
| `GG/Frontend/src/app/components/dashboard/types.ts` | 1 | **New.** Contract types, verbatim, with a header comment: "Copied from features/home-dashboard.md; D6KELE-24 moves these into api/dashboardApi.ts" |
| `GG/Frontend/src/app/components/dashboard/dashboardFixture.ts` | 1 | **New.** `dashboardFixture`, `emptyDashboardFixture` |
| `docs/tasks/006-dashboard-layout.md`, `-plan.md` | 1 | **New** |
| `GG/Frontend/src/app/components/dashboard/HomeDashboard.tsx` | 2 | **New.** Layout, slots, placeholders, DEV toggle |
| `GG/Frontend/src/app/routes.tsx` | 2 | `/home` → `HomeDashboard` |
| `GG/Frontend/src/app/components/DashboardHome.tsx` | 2 | **Deleted** (D5) |

No backend, API, schema or new dependency changes.

## Steps

1. **PR 1:** `types.ts`, then `dashboardFixture.ts`. Check: `npm run lint`, `npm run typecheck` (no new errors; the file must type-check against `DashboardSummary` with no casts, AC2). Open the PR and tell the owners of D6KELE-11/13/14/16/24.
2. **PR 2:** `HomeDashboard.tsx` with the grid, placeholders and DEV toggle; route change; delete `DashboardHome.tsx`. Check: lint, verify, and the browser checks below.

## Tests and verification

- No unit tests: the frontend has no test runner yet (development.md). The date helper is a plain function so it can be tested later (cases: 30 points ending today; meeting dates within 7 days).
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck, no new errors against the 66-error baseline).
- Browser, both servers running: log in → lands on `/home` with every slot and no old cards; EN and KO; widths 360, 768 and 1280 px with no horizontal scroll; DEV toggle switches fixtures; `npm run build` output doesn't show the toggle (check `import.meta.env.DEV` gating in the preview build).

## Risks

- **Merge order with widget PRs.** Widgets that merge before PR 2 have no slot to plug into. Their owners wire them in after PR 2, or PR 2 wires any widget already on `main`. Whichever merges second does the one-line swap.
- **Types drift.** If D6KELE-24 lands first with `dashboardApi.ts`, PR 1 imports the types from there instead of creating `types.ts`.
- **Figma mismatch** (D3). The grid is a proposal until the owner checks it against the prototype.
