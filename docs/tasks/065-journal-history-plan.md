# Plan: Task 065, Journal history: list past entries, read one, delete (D6KELE-104)

**Status:** approved by the ticket owner (2026-11-29) and implemented against the task 059 contract with a mocked API; see "Results" below. **Integration with the real API waits for task 062** (D6KELE-101), which is not built yet.

## Context

- Task 062 (the API) isn't built, and task 064 (`JournalFeedback.tsx`, `journalApi.ts`) is still in review (PR #66). This branch is based on `task/064-journal-page`, and the PR targets it until #66 merges.
- The three calls follow the contract in task 059 (PR #75): `GET /api/journal/entries?before=YYYY-MM-DD&limit=20`, `GET /api/journal/entries/:id`, `DELETE /api/journal/entries/:id`.

## Files

| File | What |
|---|---|
| `src/api/journalApi.ts` | `listJournalEntries`, `getJournalEntry`, `deleteJournalEntry`, `JOURNAL_PAGE_SIZE = 20` |
| `src/app/components/journal/journalDates.ts` (new) | `formatEntryDate` (moved from `JournalPage.tsx`), `formatEntryDateShort`, `appendEntries` (dedupe by id), `parseEntryId` |
| `src/app/components/journal/JournalHistory.tsx` (new) | `/journal/history`: list, Load more, empty, loading and error states |
| `src/app/components/journal/JournalEntryView.tsx` (new) | `/journal/:id`: read-only text, `JournalFeedback`, delete with AlertDialog, "Entry not found" |
| `src/app/components/journal/JournalPage.tsx` | "Past entries" link in the header; uses `formatEntryDate` from `journalDates.ts` |
| `src/app/routes.tsx` | `journal/history` and `journal/:id` under `Layout` |

## Behavior decisions (small, reversible)

- **Dates:** `entryDate` is built from its parts as a local date. `new Date('YYYY-MM-DD')` reads it as UTC and shows the previous day west of UTC.
- **Paging:** the server's `nextBefore` is sent back as `before`. "Load more" shows only while `nextBefore` is set. Pages are merged by `id`, and a ref guard allows one request at a time.
- **Today's entry:** the "Edit today's entry" link uses the server's `editable` flag, not the browser clock.
- **Never-checked entries:** a "Not checked yet" note instead of the feedback block. Stale feedback passes `feedbackStale` to `JournalFeedback`.
- **Delete:** only from the entry view. The dialog stays open until the request ends; a failure shows a toast and can be retried. Success → `/journal/history` and a toast. A 403/404 on delete shows "Entry not found".
- **Not found:** 403 and 404 look the same. A non-numeric id shows it without a request.
- **Entry point:** a "Past entries" button on `/journal`, because task 066 only links to `/journal`.
- **Theme tokens only** (`bg-card`, `text-muted-foreground`, `border`, `bg-accent`).

## Korean copy for Dr. Kim

| English | 한국어 |
|---|---|
| Past entries | 지난 일기 |
| Checked · {n} corrections / Checked · 1 correction | 검사 완료 · 교정 {n}개 |
| Not checked | 검사 안 함 |
| Load more | 더 보기 |
| No entries yet. Write your first one today. | 아직 일기가 없어요. 오늘 첫 일기를 써 보세요. |
| Write today's entry | 오늘의 일기 쓰기 |
| We couldn't load your entries. | 일기 목록을 불러오지 못했어요. |
| Couldn't load more entries. | 일기를 더 불러오지 못했어요. |
| Edit today's entry | 오늘의 일기 수정 |
| Delete / Cancel | 삭제 / 취소 |
| Delete this entry? This can't be undone. | 이 일기를 삭제할까요? 되돌릴 수 없어요. |
| The text and its feedback are deleted for good. | 글과 피드백이 완전히 삭제돼요. |
| Entry deleted. | 일기를 삭제했어요. |
| Couldn't delete that entry. Please try again. | 일기를 삭제하지 못했어요. 다시 시도해 주세요. |
| Entry not found | 일기를 찾을 수 없어요 |
| It may have been deleted, or the link is wrong. | 삭제되었거나 잘못된 링크일 수 있어요. |
| Go to past entries | 지난 일기 보기 |
| We couldn't load this entry. | 일기를 불러오지 못했어요. |
| Not checked yet. This entry has no feedback. | 아직 검사하지 않았어요. 이 일기에는 피드백이 없어요. |

## Results (2026-11-29)

**Checks:**

- `npm run lint`: pass.
- `npm run verify`: the build passes. `tsc` reports 63 errors, the same count as the base branch, none in the files above (all in untouched files).

**Browser:** Chrome, against a throwaway fake of the task 059 contract (not committed: auth/me, profile, today and the 3 history endpoints, 25 entries for the user plus one owned by another user, switchable errors and a 2 s delay). Views checked in a 360 px same-origin iframe.

| Case | Result |
|---|---|
| AC1: 25 entries → 20, then Load more → 25; unique ids, newest first, no gaps; Load more hidden at the end | ✅ |
| Double-clicking Load more sends one request (server log) | ✅ |
| Rows: local date for the UI language, preview, "Checked · n corrections" / "Not checked" | ✅ |
| AC2: Delete → dialog with the ticket wording → list + "Entry deleted." toast; gone after reload; server count 25 → 24 | ✅ |
| Delete fails (500) → toast, dialog stays open, still on the entry | ✅ |
| AC3: another user's entry (403), missing id (404), `/journal/abc` → "Entry not found" + link to history | ✅ |
| Entry view: checked (feedback), never checked (note), stale (note + dimmed), today (Edit link) | ✅ |
| Empty list → empty state with a link to `/journal` | ✅ |
| List and entry load errors → message + Retry; Retry recovers | ✅ |
| Loading skeletons with `role="status"` on both views (slow mode) | ✅ |
| `/journal` → "Past entries" → `/journal/history` | ✅ |
| English and Korean at 360 px: no horizontal scroll on the list, entry, not-found and journal views | ✅ |

**Not checked:**

- **End to end against the real API:** blocked on task 062. Re-run the table above once it lands.
- No unit tests: Vitest (task 075) isn't on this branch's base yet.
