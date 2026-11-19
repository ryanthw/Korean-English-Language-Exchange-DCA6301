# Task 065: Journal history: list past entries, read one, delete (D6KELE-104)

**Jira:** [D6KELE-104](https://dca-6301.atlassian.net/browse/D6KELE-104) (Task, 3 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** tasks 059 (contract), 062 (API), 064 (`JournalFeedback.tsx`)

## Goal

Learners can look back at earlier entries and their corrections, and delete an entry they don't want kept.

## Files

- `src/api/journalApi.ts`: add the following.

  ```ts
  listJournalEntries(params?: { before?: string; limit?: number }): Promise<{ entries: JournalEntrySummary[]; nextBefore: string | null }>
  getJournalEntry(id: number): Promise<{ entry: JournalEntry }>
  deleteJournalEntry(id: number): Promise<void>
  ```

- `components/journal/JournalHistory.tsx` (`/journal/history`) and `JournalEntryView.tsx` (`/journal/:id`), plus their routes in `routes.tsx`.

## Behavior

- **History list:**
  - newest first;
  - each row shows the local date (formatted for the UI language), a 120-character preview, and "Checked · {n} corrections" or "Not checked";
  - "Load more" while `nextBefore` is set;
  - an empty state ("No entries yet. Write your first one today.") with a link to `/journal`.
- **Entry view:** the full read-only text and the saved feedback (`JournalFeedback`, the same component as the page). Today's entry links back to `/journal` for editing.
- **Delete:** an AlertDialog to confirm ("Delete this entry? This can't be undone."), then go back to the list with a toast. 403/404 → "Entry not found" with a link to the history.
- Loading, empty and error states on both views.

**Out of scope:** search and filters.

## Acceptance criteria

1. Pagination loads every entry with no duplicates or gaps (check with more than 20 entries seeded locally).
2. A delete removes the entry from the list and the server; a reload confirms it.
3. Another user's entry id shows "Entry not found" (the API returns 403).
4. `cd GG/Frontend && npm run lint && npm run verify` pass. Checked in the browser in English and Korean at 360 px wide with no horizontal scroll. All strings use `t('English', '한국어')`. Uses `components/ui/*` and theme tokens only.

## Refs

Patterns: the tutor history list and delete confirm in `components/tutor/TutorHome.tsx` (AlertDialog, "Load more")
