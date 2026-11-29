# Task 066 plan: Journal entry points (D6KELE-105)

Task: [066-journal-entry-points.md](066-journal-entry-points.md) · Epic D6KELE-96 · Spec: [features/writing-journal.md](../features/writing-journal.md) (PR #75)

## Merge order

This branch is cut from `main` and **merges last**, after:

1. **Task 060 (D6KELE-99):** `UserDailyActivity.journalEntries` (migration 36) and its entry in `DAILY_ACTIVITY_COUNTERS`. `loadFacts` selects the column, so on a database without migration 36 the recommendations query fails. The dashboard still loads, because `getSummary` isolates section failures, but it shows no "For you" cards.
2. **Task 064 (D6KELE-103, PR #66):** the `/journal` route. Until it lands, the new links open the 404 page.

Task 063 (D6KELE-102) is what increments `journalEntries` on the day's first checked entry. Until it lands, the card never disappears for a real user (AC2). The unit tests cover it, and the DB test uses `recordActivity({ journalEntries: 1 })`.

## Changes

### Backend: `GG/Backend/src/Service/recommendationService.js`

- Rule 10, `journalToday`: `card('journal-today', 8, 'journalToday', {}, '/journal')` while `!(f.today?.journalEntries > 0)`. Priority 8, as in the task. It ties with `questActive`; the stable sort keeps the quest first, and both rank above `play-today` (9).
- `KEY_PATTERN` accepts `journal-today`. **Not in the task text, but needed for AC2** ("can be dismissed like the other cards"). Without it, `POST /api/dashboard/recommendations/journal-today/dismiss` is rejected as an invalid key.
- `loadFacts` selects `journalEntries` and defaults `today.journalEntries` to 0 when there's no row.

### Frontend

- `dashboard/quickLinkItems.ts`: `{ to: '/journal', icon: NotebookPen, label: ['Journal', '일기'] }`, after AI Tutor.
- `dashboard/QuickLinks.tsx`: grid `sm:grid-cols-3 lg:grid-cols-7` → `sm:grid-cols-4 lg:grid-cols-8`, so 8 links still fit one row on desktop and make two even rows of 4 on tablets. At 360 px it stays 2 columns (4 rows).
- `api/dashboardApi.ts`: `'journalToday'` added to `RecommendationReason`. `dashboard/types.ts` only re-exports this file.
- `dashboard/recommendations.ts`: "Write today's journal entry" / "오늘의 일기를 써 보세요", button "Write" / "쓰기".
- `dashboard/RecommendationsSection.tsx`: `journalToday: NotebookPen` in `ICONS`.
- `dashboard/dashboardFixture.ts`: the card in `allRecommendationsFixture` ("All card types").
- `tutor/TutorHome.tsx`: an outline button "Daily journal" / "오늘의 일기" with `NotebookPen`, after "View vocabulary", linking to `/journal`.

### Docs

- `features/home-dashboard.md`: the `journalToday` row in "Recommendation keys and params", and the reason union.
- `design/ui-spec.md`: **no change here.** PR #75 (task 059) already adds the note: no bottom-nav item, `TODO(team)`.

## Decisions (approved 2026-11-29)

| # | Question | Decision |
|---|---|---|
| 1 | Dependencies 060/064 aren't on `main` | Branch off `main`, merge after 060 and #66 |
| 2 | ui-spec nav note | Rely on PR #75; don't duplicate |
| 3 | Korean for the tutor link | "Daily journal" / "오늘의 일기" (matches the card copy) |
| 4 | Frontend test | Add a vitest for the card copy |

## Tests

- `test/recommendationService.test.js`: rule 10 fires with `journalEntries` 0, with no counter and with no row. It doesn't fire after a checked entry, the fill never re-adds it, it can be dismissed, and it ranks between the quest and play-today. `validateKey` accepts `journal-today`. `quiet()` and two fixtures that override `today` get `journalEntries: 1`, so the existing tests keep testing what they did.
- `test/recommendationService.db.test.js` (runs with `DB_HOST`, needs task 060): another user's checked entry doesn't hide the card, and the user's own does. The `today` fact now includes `journalEntries`.
- `src/app/components/dashboard/recommendations.test.ts` (vitest): English and Korean copy, no params needed, the fixture includes the card, and dismissing hides it.

## Out of scope

Push or email reminders. A navigation item (`TODO(team)`).
