# Task 066: Journal entry points: dashboard quick link, recommendation, AI Tutor link (D6KELE-105)

**Jira:** [D6KELE-105](https://dca-6301.atlassian.net/browse/D6KELE-105) (Task, 2 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** tasks 060 (`journalEntries` counter), 064 (`/journal` page)

## Goal

Users can find the journal from the places they already use, without crowding the navigation. Frontend and a small backend change.

## Scope

- **Quick link:** add `{ to: '/journal', icon: NotebookPen, label: ['Journal', '일기'] }` to `QUICK_LINKS` (`dashboard/quickLinkItems.ts`).
- **Recommendation `journalToday` (backend):** add a rule to `recommendationService.js`, next to `playGameToday`:

  ```js
  (f) => (!(f.today?.journalEntries > 0) ? [card('journal-today', 8, 'journalToday', {}, '/journal')] : [])
  ```

  `loadFacts` must select the `journalEntries` counter for today. Add a unit test to the existing recommendations test file.
- **Recommendation `journalToday` (frontend):**
  - add `'journalToday'` to `RecommendationReason` (`dashboard/types.ts`);
  - copy in `recommendations.ts`: "Write today's journal entry", button "Write"; Korean "오늘의 일기를 써 보세요", button "쓰기";
  - an icon in `ICONS` (`RecommendationsSection.tsx`, `NotebookPen`);
  - add it to the dashboard fixture's "all card types" list.
- **AI Tutor page:** a "Daily journal" card or button next to "View vocabulary" on `/tutor`, linking to `/journal`.
- **Navigation:** no new bottom-nav item (six items at 360 px is already the limit). Note this in `ui-spec.md`, as `TODO(team)` if the team wants a nav item later.

**Out of scope:** push or email reminders.

## Acceptance criteria

1. The quick link and the tutor-page link open `/journal`.
2. The recommendation shows until the user's first checked entry today, then disappears on the next dashboard load. It can be dismissed like the other cards.
3. `?fixture=1` with "All card types" shows the journal card.
4. `cd GG/Frontend && npm run lint && npm run verify` and `cd GG/Backend && npm run verify && npm run lint` pass. Tests in the same commit. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll.

## Refs

`dashboard/quickLinkItems.ts` · `dashboard/recommendations.ts`, `types.ts`, `RecommendationsSection.tsx` · `GG/Backend/src/Service/recommendationService.js` · `components/AppShell.tsx` · `components/tutor/TutorHome.tsx`
