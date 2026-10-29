# Task 012 plan — Streak card (frontend)

Status: **D1 (wire into `HomeDashboard.tsx`) approved, Korean copy to be checked by Dr. Kim's reviewer, ticket key D6KELE-11 confirmed (2026-10-28). Implemented; browser check done by Davis on the ticket (all four AC states, 360 px, EN/KO).**

Task: Jira "Create streak display component - Frontend" (Epic D6KELE-4 · IP US1 AC4). The contract's ticket map calls this ticket **D6KELE-11** (`StreakCard`); confirm the key before the PR. Spec: [home-dashboard.md → Integration contract](../features/home-dashboard.md#integration-contract-sprint-1) and "Empty states".

## What the code does today (findings)

1. **Everything the ticket depends on has merged.** On `origin/main` (c48104d), `components/dashboard/` has `DashboardEmptyState.tsx` and `emptyStates.ts` (D6KELE-18), `types.ts` (exports `Streak`), `dashboardFixture.ts` (D6KELE-10) and `HomeDashboard.tsx`. So the ticket's "inline placeholder until D6KELE-18 merges" fallback is not needed. The card uses `useEmptyStateCopy().streak`, which already holds "Practice today to start a streak" / "오늘 연습하고 연속 학습을 시작해 보세요" with a "Start practicing" button to `/games`.
2. **`Streak` type** is in `dashboard/types.ts`. `LearningStatsCard` re-declares its own copy of its type (task 004 D1). This card imports from `./types` instead, because that file now exists.
3. **`HomeDashboard.tsx` still has a `WidgetPlaceholder` titled "Streak" for this slot** (comment "StreakCard (D6KELE-11): data, loading"). The `LearningStatsCard` PR swapped its own placeholder in the same way, so this PR does the same for the streak slot.
4. **The fixture only covers two of the four acceptance states.** `dashboardFixture.streak` is `{ days: 5, practicedToday: true }` and `emptyDashboardFixture.streak` is `{ days: 0, practicedToday: false }`. `{1,true}`, `{5,false}` and `{30,true}` need a local harness (D2).
5. **No frontend test runner** (development.md → "Writing tests"). The label logic goes in a plain `.ts` file so it can be tested once Vitest is added.
6. **Contract wording differs slightly from recommendation rule 2** ("Practice today to keep your {n}-day streak"). They are separate surfaces, so this card uses the ticket's hint text unchanged. No contract change is needed.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Wire the card into `HomeDashboard.tsx` in this PR? (The ticket lists only `StreakCard.tsx` as in scope.) | (a) Yes: replace the "Streak" placeholder with `<StreakCard data={summary?.streak} loading={fixturesLoading} />`, as task 004 did. (b) No: leave the placeholder for D6KELE-24 | **(a).** It is a 2-line change in the slot the layout comment reserves for this widget, and it makes the card checkable in the browser. D6KELE-24 later replaces `loading` with the hook's value |
| D2 | How to check the four acceptance states in the browser | (a) Local, **uncommitted** harness with inline values, then revert (task 004 D3). (b) Add states to the committed fixture. (c) Committed dev-only preview route | **(a).** `dashboardFixture.ts` is D6KELE-10's file and the contract says it holds "a realistic user". The PR lists the states checked |
| D3 | What a "done" state looks like when `practicedToday` is true (copy visible to the client) | Ticket text is "Practiced today ✓". Must not rely on color alone | Use a `CheckCircle2` icon (`aria-hidden`) plus the visible text "Practiced today ✓" / "오늘 연습 완료 ✓". The Korean string is a **new draft for Dr. Kim's review**, like the other Korean copy (ui-spec.md) |
| D4 | Edge: `days === 0` with `practicedToday === true` (the backend shouldn't produce it) | (a) Treat `days === 0` as empty, as the ticket says. (b) Show the done indicator | **(a).** The ticket keys the empty state on `days === 0` only |
| D5 | Edge: `data` undefined and not loading | Contract: "No data and not loading → the widget's empty state" | Render the empty state. Same for a non-finite or negative `days` (treated as 0), so the card never shows "NaN days" |

Small details (my call, listed for the report): icon sizes and spacing follow `LearningStatsCard` (`Card className="gap-4"`, `CardHeader pt-5`, `CardContent pb-5`); Korean count uses `Intl.NumberFormat` (`ko-KR`) via the existing `formatNumber` helper in `learningStats.ts` if it fits, otherwise plain `String(days)` (a streak never reaches 1,000); title is "Streak" / "연속 학습", the same as the current placeholder.

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/streak.ts` | **New.** Pure helpers: `normalizeStreakDays(days)` (finite, non-negative integer, else 0) and `streakDaysLabel(days, language)` → EN `"1 day"` / `"5 days"`, KO `"5일"`. Takes `language` rather than `t`, because pluralization differs per language, not per string |
| `GG/Frontend/src/app/components/dashboard/StreakCard.tsx` | **New.** Props `{ data?: Streak; loading?: boolean }`, imports `Streak` from `./types`. States below |
| `GG/Frontend/src/app/components/dashboard/HomeDashboard.tsx` | Replace the Streak `WidgetPlaceholder` with the card (D1), using the same `min-w-0` wrapper `LearningStatsCard` uses |

No backend, API, schema, route or contract changes. No new dependency (`lucide-react` `Flame` and `CheckCircle2` are already available).

### Card states

- **loading** → skeletons arranged like the data state (flame circle, number, label, status line) inside the same `Card` and a `CardContent` with `min-h-40`, so it matches the empty state's minimum height and nothing jumps when data arrives.
- **empty** (`!data` or `days === 0`) → `<DashboardEmptyState icon={Flame} {...emptyCopy.streak} />`. `useEmptyStateCopy()` is called at the top of the component.
- **data, `practicedToday`** → `Flame` + "5 days" + `CheckCircle2` "Practiced today ✓".
- **data, `!practicedToday`** → `Flame` + "5 days" + hint "Practice today to keep your streak" / "오늘 연습하고 연속 기록을 이어가세요". (The hint is text, so it doesn't depend on color.)
- The number and label are read as one phrase ("5 days") with the flame `aria-hidden`; the status line is plain text, announced as is.
- Layout stays in one column, `min-w-0` and `break-keep` on text, so 360 px has no horizontal scroll.

## Steps

1. `streak.ts`. Check: `npm run lint`, `npm run typecheck`.
2. `StreakCard.tsx` with all four states. Check: lint + typecheck.
3. Wire into `HomeDashboard.tsx` (D1). Check: lint + `npm run verify`.
4. Browser check with the local harness (D2), then revert the harness.
5. Report.

## Tests and verification

- No unit tests: the frontend has no test runner yet. Cases for `streak.ts`, to be added with Vitest later: `streakDaysLabel(0|1|2|30, 'en')` → `0 days`/`1 day`/`2 days`/`30 days`; `(5, 'ko')` → `5일`; `normalizeStreakDays(NaN | -3 | 2.7 | undefined)` → `0 | 0 | 2 | 0`.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck, no new errors).
- Browser, both servers per development.md, English and Korean at 360 px with no horizontal scroll: `{0,false}` (empty state with link to `/games`), `{1,true}` ("1 day", no plural), `{5,false}` (hint shown), `{30,true}` (done indicator), `loading` (skeleton, same height as the empty state), and the dev "Empty data" switch on `/home`.
- Network tab on `/home` confirms the card makes no request of its own (AC: never fetches).
- Anything I can't run (e.g. no DB for the backend the page needs) will be said explicitly in the report.

## Risks

- **Merge order with other widget PRs.** Several tickets edit `HomeDashboard.tsx` slots. Conflicts should be confined to adjacent lines; whichever PR lands second rebases.
- **Korean copy** for the done indicator is new and unreviewed (D3).
- **Time zone.** `practicedToday` comes from the server in the user's zone (streak rules in the spec). The card trusts it and does no date math.
