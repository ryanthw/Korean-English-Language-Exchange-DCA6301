# Task 011 — Trends chart widget (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-45** "Trends chart widget - Frontend" (Epic D6KELE-4, Sprint 1). Iteration Plan Feature 3 US1 AC5 |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (`Trends`, `DashboardRange`, frontend structure, widget rules, empty states), [design/ui-spec.md](../design/ui-spec.md) (charts via `components/ui/chart.tsx`, tokens, 360 px) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: whoever owns D6KELE-10 (layout + fixture), D6KELE-22 (trend points) and D6KELE-24 (data wiring) |
| Branch | `task/011-trends-chart` |
| Plan | [011-trends-chart-plan.md](011-trends-chart-plan.md) |
| Depends on | D6KELE-22 (PR #4, merged): `progressService.getTrends`. D6KELE-10 (layout + fixture, merged). D6KELE-18 (empty-state copy, merged in PR #14). D6KELE-24 (`useDashboardSummary(range)`) **has not landed yet** (plan D4) |

## Why

The Home Dashboard's **Trends** widget shows the user's practice activity and XP over time, with a 7-day / 30-day / all-time toggle (IP US1 AC5). The backend already returns the points (`progressService.getTrends`, task 003). This task builds the presentational chart.

## Scope

**In scope**

1. **`TrendsChart.tsx`** `{ data?: Trends; loading?: boolean; range: DashboardRange; onRangeChange: (r: DashboardRange) => void }` (contract).
2. `components/ui/chart.tsx` (Recharts) bar chart: bars = `activities`, plus `xpEarned` (second series or a toggle between the two; pick what reads best at 360 px and note it in the PR). Daily x-axis labels for `bucket: 'day'`, "week of" labels for `'week'`, localized dates.
3. Range toggle with `components/ui/tabs` or `toggle-group`, labels 7 days / 30 days / All time (7일 / 30일 / 전체).
4. Accessible: a text summary under the chart ("12 activities, 340 XP in the last 30 days"); colors from theme tokens.
5. Skeleton while loading. Empty state when every point is zero.

**Out of scope**

- Computing the points (D6KELE-22, done), other metrics (practice minutes, words per week).
- Data fetching (D6KELE-24), the empty-state component and copy (D6KELE-18, done).

## Acceptance criteria (from the ticket)

1. Renders 7, 30 and N-week fixtures legibly at 360 px and desktop.
2. Changing range calls `onRangeChange` and shows the chart's own loading state.
3. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
