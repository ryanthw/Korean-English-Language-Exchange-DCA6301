# Task 004 plan — Learning stats card and level progress bar (frontend)

Status: **agent-proposed; D1–D4 decided by the ticket owner, Ryan Walker, 2026-10-25 (all as recommended). D5 copy is the proposed wording, open to change in review.**

Task: [004-learning-stats-card.md](004-learning-stats-card.md) · Jira D6KELE-13

## What the code does today (findings)

1. **None of the dashboard frontend exists yet.** `GG/Frontend/src/app/components/dashboard/` doesn't exist on `main` or any remote branch, and there is no open PR for D6KELE-10 (`HomeDashboard.tsx`, `dashboardFixture.ts`), D6KELE-18 (`DashboardEmptyState.tsx`) or D6KELE-24 (`dashboardApi.ts`). `/home` still renders the v5 link cards in `DashboardHome.tsx`.
2. **The level math already matches the Games page.** The backend's `learning.xpIntoLevel` is `useraccount.xp` and `xpPerLevel` is `xpForLevel(level)` (`progressService.js:45-46`). The Games page header and `GamesProfile.tsx` show `xp / xpToNext`, where `xpToNext` is also `xpForLevel(level)` (`gameRoutes.js:24`). Both pages compute `Math.round(xp / xpToNext * 100)` capped at 100. AC1 ("numbers match the Games page") holds as long as this card uses the same fields.
3. **`components/ui/progress` doesn't clamp.** It passes `value` to Radix and sets `translateX(-${100 - value}%)`. A value over 100 or below 0 would draw outside the track, so the card clamps before passing it in.
4. **No frontend test runner** (development.md → "Writing tests"). The logic goes in a plain `.ts` module so it can be tested once Vitest is added.
5. **Theme tokens:** `bg-card`, `text-muted-foreground`, `bg-primary`, `bg-accent` (skeleton) etc. in `src/styles/theme.css`. Existing pages mostly use raw Tailwind colours (`text-neutral-600`, `bg-blue-50`); this card uses tokens per ui-spec.md.

## Decisions

| # | Question | Options | Decision |
|---|---|---|---|
| D1 | `LearningStats` type: `dashboardApi.ts` (D6KELE-24) doesn't exist yet | (a) Copy the interface into a small `dashboard/types.ts`; D6KELE-24 later re-exports or replaces it. (b) Create `api/dashboardApi.ts` with only the types. (c) Declare it inside `LearningStatsCard.tsx` | **(c)**, decided 2026-10-25: the contract says "copy the types from here" until D6KELE-24 merges. Keeping it in the card file avoids creating files other tickets own; D6KELE-24 swaps it for an import |
| D2 | Empty state: `DashboardEmptyState` (D6KELE-18) doesn't exist yet | (a) Create `DashboardEmptyState.tsx` with exactly the contract's props; D6KELE-18 refines it. (b) Render a local empty state in the card and switch to the shared one when D6KELE-18 merges. (c) Wait for D6KELE-18 | **(a)**, decided 2026-10-25: one small file with the contracted props `{ icon, message, actionLabel, actionTo }`, so no widget has to be changed later. Tell the D6KELE-18 owner so they build on it instead of starting a second one |
| D3 | Fixture and browser check: `dashboardFixture.ts` (D6KELE-10) and the `/home` layout don't exist yet | (a) Check the card in a local, **uncommitted** harness (mount it in `DashboardHome.tsx` with inline fixture values for each state), then revert. (b) Commit a dev-only preview route. (c) Create `dashboardFixture.ts` now | **(a)**, decided 2026-10-25: nothing extra to review or delete. The PR lists the states checked. D6KELE-10 owns the fixture |
| D4 | Pronunciation tile format (copy visible to the client) | (a) "82" with a muted "/ 100". (b) "82%". (c) "82" | **(a)**, decided 2026-10-25: the score is 0–100, and "%" suggests accuracy, which overclaims a speech score (task 003 finding 5) |
| D5 | Tile labels (new UX copy, Korean is a draft for Dr. Kim) | "Words learned / 배운 단어", "Games played / 플레이한 게임", "Avg. pronunciation / 평균 발음 점수", card title "Learning stats / 학습 통계" | Proposed wording; change it in review if needed |
| D6 | Review (2026-10-26): drill `score` is the share of phrases completed (client-reported, `pronunciation-drill/submit`), not a speech score. Should the tile say "Drill completion"? | (a) Keep "Avg. pronunciation" per the contract and IP US1 AC2; decide the label once for D6KELE-13 and D6KELE-47 with the team/Dr. Kim. (b) Rename to "Avg. drill completion" / "평균 드릴 완료율" ("82%") now and update the contract. (c) Keep the label and add a "Based on drills completed" note | **(a)**, decided by the ticket owner, 2026-10-26: the label follows the contract; a rename is a one-string follow-up once the team decides |

Small implementation details (my call, listed for the report): number formatting with `Intl.NumberFormat` (`en-US` / `ko-KR`, both give "1,500"); the bar's `value` isn't rounded, but the accessible label is; `lucide-react` icons `BookOpen`, `Gamepad2`, `Mic` for the tiles and `BarChart3` for the empty state.

## Files

| File | Change |
|---|---|
| `GG/Frontend/src/app/components/dashboard/learningStats.ts` | **New.** Pure helpers: `levelProgressPercent(xpIntoLevel, xpPerLevel)` (0 for `xpPerLevel ≤ 0` or non-finite input, clamped 0–100), `isLearningStatsEmpty(data)`, `formatNumber(n, language)` |
| `GG/Frontend/src/app/components/dashboard/LevelProgressBar.tsx` | **New.** Props `{ level; xpIntoLevel; xpPerLevel }`. Label row + `<Progress value={…} aria-label={t('Level progress', '레벨 진행도')} />` |
| `GG/Frontend/src/app/components/dashboard/LearningStatsCard.tsx` | **New.** Props `{ data?: LearningStats; loading?: boolean }`. `Card` with title, `LevelProgressBar`, three tiles in a `grid-cols-3` that stays readable at 360 px. States: loading → skeleton of the same layout; empty (D2) → empty state; else data. Exports `LearningStats` (D1) |
| `GG/Frontend/src/app/components/dashboard/DashboardEmptyState.tsx` | **New, only if D2 = (a).** Props per contract, `Link` button to `actionTo` |

No backend, API, schema or route changes. `DashboardHome.tsx` is only touched locally for the check in D3 and isn't committed.

## Steps

1. `learningStats.ts` helpers. Check: `npm run lint`, `npm run typecheck`.
2. `LevelProgressBar.tsx`. Check in the harness: `{3, 240, 1500}` → 16 %, label "Level 3 · 240 / 1,500 XP" (EN) and "레벨 3 · 240 / 1,500 XP" (KO); `xpPerLevel: 0` → empty bar, no `NaN`/`Infinity`; `xpIntoLevel > xpPerLevel` → full bar, not overflowing.
3. `DashboardEmptyState.tsx`, then `LearningStatsCard.tsx` with all states. Check in the harness: data, `avgPronunciationScore: null` → "—" + "No drills yet", all-zero (`emptyDashboardFixture.learning` values from the contract) → empty state, `loading` → skeleton with no layout jump when it switches to data, `data` undefined → empty state.
4. Verification and report.

## Tests and verification

- No unit tests: the frontend has no test runner yet (development.md). The helpers in `learningStats.ts` are written to be tested when one is added; the PR lists the cases above as the future test list.
- `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck, no new errors).
- Browser: both servers running, harness states above in English and Korean at 360 px width with no horizontal scroll (Chrome DevTools device toolbar).
- AC1's "matches the Games page once data is wired" can only be checked after D6KELE-24; until then it rests on finding 2 (same fields, same formula).

## Risks

- **Merge order.** If D6KELE-18 lands its own `DashboardEmptyState.tsx` first, whichever PR merges second resolves the conflict. Telling its owner now (D2) avoids that.
- **Rounding mismatch with the Games page.** The Games page rounds to whole percent; the bar here uses the exact value. The visible numbers (level, XP) are identical, and the difference in bar width is under 1 %.
