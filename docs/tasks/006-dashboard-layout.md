# Task 006 — Home Dashboard layout and fixtures (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-10** "Build central dashboard structure layout - Frontend" (Epic D6KELE-33, Sprint 1). Iteration Plan Feature 3 US1 AC1, AC9. Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (response types, frontend structure, widget rules, empty shapes), [design/ui-spec.md](../design/ui-spec.md) (Figma prototype, components, tokens, 360 px), [design/user-flows.md](../design/user-flows.md) → 4. Home Dashboard |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: owners of D6KELE-11/13/14/16 (build against the fixture) and D6KELE-24 (moves the types into `dashboardApi.ts`) |
| Branch | `task/006-dashboard-layout` (PR 1: types + fixtures), then `task/006b-dashboard-layout` (PR 2: page layout). See the plan |
| Pull requests | [#9](https://github.com/ryanthw/Korean-English-Language-Exchange-DCA6301/pull/9) types + fixtures (merged 2026-10-26), [#11](https://github.com/ryanthw/Korean-English-Language-Exchange-DCA6301/pull/11) `/home` layout |
| Plan | [006-dashboard-layout-plan.md](006-dashboard-layout-plan.md) |
| Depends on | Nothing. D6KELE-24 (`dashboardApi.ts`) hasn't merged, so the contract's types go in a local `types.ts` (allowed by the ticket) |

Task number 002 is reserved (task 001's follow-up). 004 and 005 are used by open branches.

## Why

Every dashboard widget ticket needs (1) a page with a slot to plug into and (2) realistic sample data to build against before the backend and data-fetching tickets land. This task provides both and retires the v5 static link cards on `/home`.

## Scope

**In scope**

1. **Types + fixtures (land first, as their own small PR).** `components/dashboard/types.ts` with the contract's response types copied exactly. `components/dashboard/dashboardFixture.ts` exporting `dashboardFixture: DashboardSummary` (a realistic user, every section filled) and `emptyDashboardFixture: DashboardSummary` (the contract's empty shapes).
2. **`components/dashboard/HomeDashboard.tsx`**, and point `/home` at it in `routes.tsx`. Remove the old link cards (`DashboardHome.tsx`).
3. **Responsive layout** following the Figma prototype. Order top to bottom: "For you" recommendations; profile summary + streak + learning stats; trends; social stats + milestones; up next; activity feed; quick links. One column at 360 px.
4. **A slot per widget** with the props from the contract's Frontend structure table. Until a widget's ticket merges, its slot renders a placeholder `Card` with the bilingual widget title.
5. **Temporary data source:** `HomeDashboard` passes `dashboardFixture` to the slots, with a dev-only toggle for the empty fixture.

**Out of scope (other tickets)**

- Fetching data (D6KELE-24), the widgets themselves (their own tickets), empty-state copy and `DashboardEmptyState` (D6KELE-18).
- Removing the v5 `GET /api/v1/dashboard/:userId` endpoint (api.md says to delete it once `/home` is replaced; backend, reported only).

## Acceptance criteria (from the ticket)

1. Logging in lands on `/home`, which shows the new layout with every widget slot and no old link cards.
2. `dashboardFixture` and `emptyDashboardFixture` type-check against `DashboardSummary` exactly as written in the contract.
3. Layout holds at 360 px, tablet and desktop with no horizontal scroll. Slot headings are bilingual.
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
