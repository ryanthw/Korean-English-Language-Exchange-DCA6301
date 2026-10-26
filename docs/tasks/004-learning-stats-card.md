# Task 004 — Learning stats card and level progress bar (frontend)

| | |
|---|---|
| Source | Jira **D6KELE-13** "Create progress bar component - Frontend" (Epic D6KELE-4, Sprint 1). Scope widened to the whole Learning stats card (team decision 2026-10-23). Iteration Plan Feature 3 US1 AC2 |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → "Integration contract (Sprint 1)" (`LearningStats` type, frontend structure, widget rules, empty states), [api.md](../api.md) (`learning.xpIntoLevel` / `xpPerLevel`), [design/ui-spec.md](../design/ui-spec.md) (components, tokens, 360 px) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: whoever owns D6KELE-10 (layout + fixture), D6KELE-18 (empty state) and D6KELE-24 (data wiring) |
| Branch | `task/004-learning-stats-card` |
| Plan | [004-learning-stats-card-plan.md](004-learning-stats-card-plan.md) |
| Depends on | D6KELE-22 (PR #4, merged): the `learning` data contract. D6KELE-10 (fixture), D6KELE-18 (`DashboardEmptyState`) and D6KELE-24 (`dashboardApi.ts` types) **have not landed yet** (plan D1–D3) |

## Why

The Home Dashboard's **Learning stats** widget shows the user's level and XP progress, words learned, games played and average pronunciation score in one card (IP US1 AC2). The backend already returns these numbers (`progressService.getLearningProgress`, task 003). This task builds the presentational components that render them.

## Scope

**In scope**

1. **`LevelProgressBar.tsx`** `{ level, xpIntoLevel, xpPerLevel }`: `components/ui/progress` with value `xpIntoLevel / xpPerLevel` clamped to 0–100 %, and the label "Level 3 · 240 / 1,500 XP" / "레벨 3 · 240 / 1,500 XP". If `xpPerLevel` is 0 (or not a positive number), the bar is empty instead of dividing by zero.
2. **`LearningStatsCard.tsx`** `{ data?: LearningStats; loading?: boolean }`: the progress bar plus three stat tiles (words learned, games played, average pronunciation score). `avgPronunciationScore === null` shows "—" with "No drills yet" / "아직 기록 없음", never 0.
3. **Loading:** `components/ui/skeleton` placeholders at the card's final size (no layout jump).
4. **Empty state:** when `gamesPlayed === 0 && wordsLearned === 0 && xp === 0`, or `data` is missing and not loading, the contract's Learning stats empty state ("Complete your first game to start tracking progress", action → `/games`).
5. Display logic (percentage, clamping, empty check, number formatting) in a plain TypeScript module so it can be tested once the frontend has a test runner (development.md → "Writing tests").

**Out of scope**

- Computing the numbers (D6KELE-22, done), the trends chart (D6KELE-45), changing the level curve.
- Page layout, `/home` routing and the fixture (D6KELE-10), data fetching (D6KELE-24), the shared empty-state component and its copy (D6KELE-18).

## Acceptance criteria (from the ticket)

1. With `{ level: 3, xpIntoLevel: 240, xpPerLevel: 1500 }` the bar shows 16 %, and the numbers match the Games page for the same user once data is wired.
2. `avgPronunciationScore: null` never renders as 0.
3. Empty fixture → empty state. Loading → skeleton.
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.
