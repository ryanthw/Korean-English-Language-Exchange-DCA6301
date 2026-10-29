# Task 011 plan — Trends chart widget (frontend)

Status: **agent-proposed; D1–D4 decided by the ticket owner, Ryan Walker, 2026-10-27 (D1 = b; D2–D4 as recommended). D5 copy is the proposed wording, open to change in review. Plan approved by the ticket owner 2026-10-27.**

Task: [011-trends-chart.md](011-trends-chart.md) · Jira D6KELE-45

## What the code does today (findings)

1. **The slot is a placeholder.** `HomeDashboard.tsx` renders `WidgetPlaceholder title="Trends"` as a full-width row (`md:col-span-2 lg:col-span-3`) and passes `summary?.trends`. There is no `range` state yet; `useDashboardSummary(range)` is D6KELE-24.
2. **The fixture only has a 30-day series.** `dashboardFixture.trends` is `{ range: '30d', bucket: 'day', points: 30 }` and `emptyDashboardFixture.trends` is 30 zero points. `dailyPoints(count, values, now)` is exported, so 7-day and weekly series are cheap to add. AC1 needs a 7-day and an N-week series as well.
3. **All-time has no upper bound on the number of bars.** `buildTrendPoints` (`progressService.js:74`) returns one point per week from the user's first activity's Monday to this week's Monday. A new user gets 1 bar; a user from last year gets 52+. The chart has to stay legible for both (tick thinning, bar width).
4. **`date` is a plain `YYYY-MM-DD` local date.** `new Date('2026-10-27')` parses as UTC midnight, which shows the previous day in US time zones. Dates must be parsed as local (`new Date(y, m - 1, d)`), the same way the fixture builds them.
5. **`components/ui/chart.tsx` isn't used anywhere yet.** It wraps Recharts 2.15.2 (`ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, `ChartLegend`) and maps a `ChartConfig` to `--color-<key>` CSS variables. Its default class is `aspect-video`, which is only ~180 px tall at 360 px; a fixed height (`h-48`/`h-56`) reads better.
6. **Theme tokens exist for charts:** `--chart-1` … `--chart-5` in `styles/theme.css` (light and dark). Bars use `var(--chart-1)` / `var(--chart-2)`.
7. **`components/ui/toggle-group` and `tabs` both exist.** Tabs implies tab panels (ARIA `tablist`); a range picker is a single-choice control, which `ToggleGroup type="single"` models directly.
8. **No frontend test runner** (development.md → "Writing tests"). Display logic goes in a plain `.ts` module, as in `learningStats.ts`.

## Decisions (ticket owner)

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | How to show `xpEarned` next to `activities` (ticket: "pick what reads best at 360 px") | **(a)** One series at a time with a small metric switch "Activities / XP" (`활동 / XP`), default Activities; the text summary always gives both. **(b)** Grouped bars, two Y axes. **(c)** Activities bars + XP line on a second Y axis (`ComposedChart`) | **(b)**, decided 2026-10-27: both series visible at once. Activities (0–5) on the left axis, XP (0–500+) on the right, each with its own `--chart-*` color and a `ChartLegend`. To keep 360 px legible: narrow Y axes (~28 px), integer ticks, few ticks (`tickCount` 3–4), small `barGap`/`barCategoryGap`, X ticks thinned (see below). Recommended (a) was a metric switch; the risk with (b) is crowding on 30-day and long all-time series, checked in step 3 |
| D2 | Range toggle and the new-range loading state (AC2) | **(a)** Header with title + `ToggleGroup` (7 days / 30 days / All time); the toggle shows the `range` prop, and `loading` replaces only the plot area and summary with a skeleton of the same height, so the header doesn't move. **(b)** Skeleton for the whole card | **(a)**, decided 2026-10-27. The ticket asks for the chart's *own* loading state, and the contract says other widgets keep their data while the range changes. Also treat `data.range !== range` as loading, so stale bars never sit under the new range label |
| D3 | Empty state when every point is zero | **(a)** Keep the header and toggle, show `DashboardEmptyState` with `copy.trends` in the plot area. **(b)** Replace the whole card body (toggle hidden) | **(a)**, decided 2026-10-27. A user can have nothing in the last 7 days but activity all-time; hiding the toggle would trap them in the empty range. `data` missing and not loading → same empty state |
| D4 | Fixtures for AC1 and dev range switching (fixture file is D6KELE-10's; data wiring is D6KELE-24's) | **(a)** Add `trendsFixtures: Record<DashboardRange, Trends>` to `dashboardFixture.ts` (7 daily, 30 daily, ~20 weekly), and in `HomeDashboard.tsx` add `range` state that picks the fixture by range in dev builds; D6KELE-24 replaces it with `useDashboardSummary(range)`. **(b)** Check 7d / N-week only in an uncommitted local harness | **(a)**, decided 2026-10-27. It's how `LearningStatsCard` was wired (dev fixture behind `import.meta.env.DEV`), it lets reviewers click the toggle, and `range` state is something D6KELE-24 needs anyway. I'll tell the D6KELE-24 owner. A short simulated delay on range change in dev makes the loading state visible |
| D5 | New copy (client-visible; Korean is a draft for Dr. Kim) | Title "Trends / 학습 추이" (existing placeholder). Ranges "7 days / 7일", "30 days / 30일", "All time / 전체" (ticket). Legend "Activities / 활동", "XP / XP". Summary "12 activities, 340 XP in the last 30 days" / "최근 30일 동안 활동 12회, 340 XP"; 7 days analog; all-time "… since you started" / "시작한 이후 활동 12회, 340 XP". Week label "Week of Oct 20" / "10월 20일 주" | Proposed wording; change in review if needed |

### Review follow-ups (PR #15 review on D6KELE-45, 2026-10-28)

Decided by the ticket owner, Ryan Walker, 2026-10-29.

| # | Review item | Decision |
|---|---|---|
| D6 | The two Y axes have no labels or colors, so it's unclear which is which. The reviewer suggested coloring the tick text with the series colors | Each Y **axis line** is drawn in its series color (3 px stroke); the tick text stays `muted-foreground`. Colored tick text would fail WCAG AA for 12 px text: `--chart-1`/`--chart-2` are 3.6:1 on the light card and `--chart-1` is 2.9:1 on the dark card, while the muted ticks are 4.8:1 and 7.6:1 |
| D7 | Recharts adds ~110 KB gzipped to the main chunk, so every page (including login) pays for it | The plot moves to **`TrendsPlot.tsx`**, which `TrendsChart` loads with `React.lazy`; the fallback is the plot skeleton (`h-56`), so the card doesn't change height. The header, toggle, summary and empty state stay in `TrendsChart`, so `HomeDashboard.tsx` doesn't change. Measured with `vite build`: main chunk 763.6 → 655.0 KB gzipped; `TrendsPlot` chunk 107.1 KB, fetched only on `/home` |
| D8 | `buildTrendPoints` returns one weekly bucket for every week since the first activity, so a 52-week history gives ~1 px bars at 360 px | Reviewer option (a), frontend only, no contract change: below the `useIsMobile` breakpoint (768 px), a weekly series plots only its last **26 weeks** (`plotPoints`, `NARROW_MAX_WEEKS` in `trends.ts`); wider screens plot every week. The summary still covers all time, and when the plot is cut a muted note follows it: "Chart shows the last 26 weeks" / "그래프는 최근 26주를 표시합니다" (Korean is a draft for Dr. Kim). The note adds one line (card 350 → 370 px) only in that case. Checked with a temporary 60-week fixture (not committed): 26 weeks / ~2 px bars at 360 px, 60 weeks / 6 px bars at 1280 px |

Small implementation details (my call, listed for the report):

- **Helpers** in `dashboard/trends.ts`: `parseLocalDate(ymd)`, `isTrendsEmpty(trends)`, `trendTotals(points)`, `formatTick(date, bucket, language)` (`Intl.DateTimeFormat` `en-US` / `ko-KR`, `month: 'numeric', day: 'numeric'` for days, `month: 'short', day: 'numeric'` for weeks), `formatTooltipLabel(…)` ("Week of …" for weeks).
- **Ticks:** Recharts `interval="preserveStartEnd"` with `minTickGap` so 30 daily or 52 weekly bars don't overlap at 360 px; `maxBarSize` so 1–7 bars don't become huge blocks. Both Y axes use integer ticks (`allowDecimals={false}`).
- **Accessibility:** the plot gets `aria-hidden` and the visible summary sentence is the text alternative (`<figure>` / `<figcaption>`). The range toggle gets `aria-label` "Time range" / "기간". `ChartTooltip` for hover/tap details.
- **Range type:** `Trends` and `DashboardRange` imported from `dashboard/types.ts` (already the shared temporary home until D6KELE-24).
- **Icon:** `TrendingUp` (lucide) for the empty state.

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/trends.ts` | **New.** Pure helpers above |
| `GG/Frontend/src/app/components/dashboard/TrendsChart.tsx` | **New.** Contracted props. `Card` → header (title, range `ToggleGroup`), plot (`ChartContainer` + `BarChart` with two `Bar`s on two `YAxis`es, `ChartLegend`, D1), summary; loading and empty states (D2, D3) |
| `GG/Frontend/src/app/components/dashboard/dashboardFixture.ts` | Add `trendsFixtures` (D4). `dashboardFixture.trends` stays `trendsFixtures['30d']` |
| `GG/Frontend/src/app/components/dashboard/HomeDashboard.tsx` | Replace the Trends placeholder with `TrendsChart`; add `range` state and dev fixture selection (D4) |

No backend, API, schema, contract or route changes.

## Steps

1. `trends.ts` helpers. Check: `npm run lint`, `npm run typecheck`.
2. Fixtures (D4). Check: typecheck; the weekly series' dates are Mondays.
3. `TrendsChart.tsx` with all states, wired into `HomeDashboard.tsx`. Check in the browser:
   - 7d, 30d, all-time (~20 weeks) and a 1-week all-time series: bars, tick labels don't overlap, dates are correct (no off-by-one), at 360 px and desktop, EN and KO.
   - Switching range calls `onRangeChange`, shows the plot skeleton without the header moving, then the new data (AC2).
   - Both series readable (D1): legend, two axes not clipped, bars distinguishable at 360 px on 30d and ~52-week series; tooltip shows both values; summary numbers equal the sum of the points.
   - Empty fixture → empty state with the toggle still usable; `loading` → skeleton; `data` undefined → empty state.
   - Dark mode colors come from `--chart-*`.
4. Verification and report; PR notes the D1 choice and how it reads at 360 px (ticket asks for it).

## Tests and verification

- No unit tests: the frontend has no test runner yet (development.md). Future test list for `trends.ts`: `parseLocalDate('2026-10-27')` is the 27th in a negative-offset zone; `isTrendsEmpty` true for all-zero and for `[]`; `trendTotals` sums both fields; `formatTick` gives `10/27` (en) and `10. 27.` (ko) for days and a week label for weeks.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck, no new errors).
- Browser checks in step 3, in English and Korean at 360 px with no horizontal scroll.

## Risks

- **Bundle size.** This is the first import of Recharts in the app (~100 KB gzip). It's already a dependency and the design names it (ui-spec.md), so no new library, but `/home` gets heavier. Addressed in review: the plot is lazy-loaded (D7).
- **Recharts `ResponsiveContainer` in a grid item** can measure 0 width or overflow if the parent has no `min-w-0`; the card wrapper gets `min-w-0` as `LearningStatsCard`'s does.
- **Merge order with D6KELE-24.** Both touch `HomeDashboard.tsx` (range state). Small conflict; whichever merges second resolves it.
