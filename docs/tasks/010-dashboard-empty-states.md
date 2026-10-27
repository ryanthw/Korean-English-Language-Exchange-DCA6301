# Task 010 — Dashboard empty states and error banner (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-18** "Add dashboard empty states - Frontend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC8. Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (frontend structure, widget rules, **Empty states** table), [design/ui-spec.md](../design/ui-spec.md) (components, tokens, 360 px, Korean drafts reviewed by Dr. Kim), [development.md](../development.md) → "Writing tests" (no frontend runner yet) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: owners of D6KELE-11/13/14/16 and D6KELE-45/46/48/50 (widgets that render the empty state) and D6KELE-24 (places the error banner) |
| Branch | `task/010-dashboard-empty-states` |
| Plan | [010-dashboard-empty-states-plan.md](010-dashboard-empty-states-plan.md) |
| Depends on | Nothing. `DashboardEmptyState.tsx` already exists on `main` (created by D6KELE-13, task 004 plan D2) with the contracted props; this task refines it and owns the copy |

## Why

A brand-new user has no games, friends, meetings or badges. Without empty states the dashboard would show rows of zeros or blank cards. Each widget should instead show a short, friendly message and one action that gets the user started (IP US1 AC8). One shared component and one copy table keep the nine widgets consistent, so widget owners import the copy instead of retyping it.

## Scope

**In scope**

1. **`DashboardEmptyState.tsx`** `{ icon: LucideIcon; message: string; actionLabel: string; actionTo: string }`: icon, message and a button-styled `Link`. Same height as the widget's normal state where practical.
2. **Empty-state copy** exported from one module (e.g. `emptyStates.ts` with `useEmptyStateCopy()` returning `t()`-translated entries keyed by widget). The text is exactly the contract's "Empty states" table.
3. **Page-level error banner** for a failed summary request: "We couldn't load your dashboard. Try again" / "대시보드를 불러오지 못했어요. 다시 시도해 주세요", with a Retry button that calls `refetch`. Exported for D6KELE-24 to place.
4. **Fixture sweep:** check every widget on `emptyDashboardFixture` once it has merged, and file follow-ups for misses.
5. **Korean review:** list the Korean strings in the PR for Dr. Kim.

**Out of scope**

- Deciding *when* a widget is empty (the contract's table defines it; each widget implements it).
- Loading skeletons (each widget).
- Placing the error banner and wiring `refetch` (D6KELE-24).

## Acceptance criteria (from the ticket)

1. With `emptyDashboardFixture`, every widget shows its empty state with a working action. No widget shows only zeros or an error.
2. All copy matches the contract table in both languages.
3. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
