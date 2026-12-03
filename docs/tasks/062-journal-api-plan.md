# Plan: Task 062, Journal API: service, controller and routes with daily check limits (D6KELE-101)

**Status:** decisions made by the ticket owner (Ryan Walker), 2026-12-02. Branch `task/062-journal-api`, from `main` with `task/060-journal-schema` (#90) and `task/061-journal-llm-gateway` (#91) merged in. **Merge #90 and #91 first**; after that, merging `main` in leaves only the 062 diff.

Contract: `docs/api.md` → "New endpoints — Writing Journal" and `docs/features/writing-journal.md`.

## Decisions

- **S1 (stacking):** branch from `main` and merge the 060 and 061 branches in; the PR targets `main`. Task 063 stacks on 062 the same way.
- **P1 (incomplete profile):**
  - Check: no target language → 409 `PROFILE_INCOMPLETE`, as the contract says. A **missing or unknown level is checked as `Beginner`**, with no error.
  - `PUT /today` that would **create** today's entry while the profile has no target language → 409 `PROFILE_INCOMPLETE`, because `JournalEntry.targetLanguage` is NOT NULL. Saving over an existing entry doesn't need the profile.
  - `api.md` adds 409 to `PUT`'s row.

## Files

| File | What |
|---|---|
| `src/Service/tutorLimits.js` | New kind `journal`: counter `journalChecks`, env `AI_DAILY_JOURNAL_CHECKS`, default 3 |
| `src/Service/journalService.js` (new) | `JournalError`, the pure helpers (`journalDateFor`, `toEntryDto`, `toSummary`, `previewOf`) and `getToday`, `saveToday`, `checkToday`, `listEntries`, `getEntry`, `deleteEntry`. `checkToday` takes `{ gateway, check }` deps for tests |
| `src/controller/journalController.js` (new) | zod validation (`content` 1–1000 after trimming; `before` YYYY-MM-DD; `limit` positive integer, capped at 50), the error mapping (`JournalError`, `LlmError` with `Retry-After`), `Cache-Control: no-store` |
| `src/route/journalRoutes.js` (new), `src/route/api.js` | Mounted at `/api/journal`, plus a line in `/api/v1/meta` |
| `.env.example` | `# AI_DAILY_JOURNAL_CHECKS=3` |
| `docs/api.md` | 409 on `PUT /today`; the journal bucket is no longer "planned" (AC4) |

## Check flow (`POST /today/check`)

1. Load the profile. No target language → 409. Level: `normalizeLevel(...) ?? 'Beginner'` (P1).
2. If `content` was given, save it first (same rules as `PUT`), **before** the limit check, so a 429 never loses it (review fix, below).
3. `checkAiAllowance(userId, 'journal')`. Over the limit → 429 `RATE_LIMITED`, `scope: 'user'`, with `retryAfterSeconds` (until local midnight) and `Retry-After`. Then, if no `content` was given, load today's entry; none → 404.
4. `generateJournalFeedback({ text: entry.content, targetLanguage: entry.targetLanguage, nativeLanguage: feedbackLanguage(...), level })`, **outside** any transaction. An `LlmError` maps to its status, and nothing is stored or counted.
5. One transaction, with locks in the order **entry → account → today's activity**. That's the tutor's account-before-activity order (review R1: no gap-lock deadlock).
   - If the entry was deleted meanwhile → 404.
   - Update the entry: `correctedText`, `feedback`, `overallComment`, `checkedContent` (the text that was **sent**, so a `PUT` that lands during the AI call shows as stale), `checkedAt`, `checkCount + 1`, `tokenCount`, `model`.
   - `recordActivity({ journalChecks: 1 })`.
   - `applyJournalReward(...)`: the task 063 hook. **It returns 0 XP in this task.**
6. Return `{ entry, checksRemaining, xpAwarded }`. `checksRemaining = max(0, limit − journalChecks after this check)`.

Like the tutor, the limit is checked before the AI call and counted after. So two checks sent at the same moment can both pass with one check left (D9, accepted for the tutor).

## Other endpoints

- `GET /today` → `{ date, entry | null, checksRemaining }`.
- `GET /entries?before&limit` → `{ entries, nextBefore }`:
  - keyset on `entryDate < before`, newest first, today's included;
  - fetches `limit + 1` rows to know whether there's a next page;
  - `nextBefore` is the last returned date, or null.
- `GET /entries/:id` and `DELETE /entries/:id`:
  - a malformed or unknown id → 404, and someone else's entry → 403;
  - DELETE doesn't touch `UserDailyActivity` (J1).
- `userId` comes from `req.user.id` only.
- DTOs never include `userId`, `checkedContent`, `tokenCount` or `model`.
- `feedbackStale` is `checkedContent !== null && content !== checkedContent`.
- `editable` is `entryDate === today`.

## Tests

- `test/journalService.test.js` (pure):
  - `toEntryDto`: no internal fields, `feedback` parsed from a string, and the stale and editable flags;
  - `toSummary` and `previewOf`: the 120-character preview, and `correctionCount`;
  - `journalDateFor` at time-zone edges, with an unset zone treated as UTC.
- `test/journalController.test.js` (fake req/res and fake service): validation 400s, and the `JournalError` and `LlmError` mapping (429 user vs service with `Retry-After`, 503, 403, 404, 409). An unknown error → 500 without its text.
- `test/journal.http.test.js` (`TZ=UTC`, DB; the gateway is stubbed with `mock.method`):
  - 401 when logged out;
  - PUT upserts one row per day;
  - PUT → 409 with no target language;
  - check → 404 with no entry, and 409 with no target language;
  - the check flow returns the entry and `checksRemaining`, and a re-check updates in place;
  - the 3rd check is allowed and the 4th gets 429 `scope: 'user'`;
  - a 503 from the gateway isn't counted, and a gateway 429 → `scope: 'service'`;
  - the gateway input holds only text, languages and level (AC3), and the level defaults to Beginner;
  - stale after an edit;
  - list pagination;
  - another user gets 403 on GET and DELETE; DELETE gives 204 and keeps `UserDailyActivity`;
  - no internal fields in any response.
- `test/tutorLimits.test.js`: `readAiLimits` includes `journal`.
- `test/journal.http.test.js` also covers **two checks at once** for a user with no activity row yet: both succeed with no deadlock, and both are counted.

## Implementation choices (small, reversible)

- **Validation lives in the controller**, as the task's file list says. The tutor validates in its service instead. The service trusts already-validated input.
- **`GET /entries`:** a `limit` over 50 is capped at 50, like the tutor's sessions list. A malformed `before` or `limit` → 400.
- **The 429 `scope: "user"` message** is "You've used today's journal checks. Please come back tomorrow." The frontend maps by `code`/`scope`, so this text isn't shown.
- **`applyJournalReward(...)`** is exported and returns 0. Task 063 fills it in.

## Results (2026-12-02)

- `npm run verify`: 704 pass, 0 fail. `npm run lint`: clean.
- Full `TZ=UTC DB_HOST=127.0.0.1 DB_NAME=lm_fresh_060 npm test` (scratch DB with migrations 35 and 36): 976 pass, 0 fail, 0 skipped. That includes `journal.http.test.js` (14 tests).
- Not run: the frontend. PRs #77 and #79 (journal UI) still call a mocked API; integrating them with this API is their follow-up.

## Review fix (2026-12-03, D6KELE-101 review)

- **Bug:** the limit check ran before `content` was saved, so `POST /today/check` with `content` over the daily limit returned 429 and dropped the text. The page sends its latest text with the check instead of a separate `PUT` and shows "Your writing is saved" on that 429 (`api.md`: "if given: save it, then check").
- **Fix:** `checkToday` saves `content` before the limit check (step 2 above). Nothing else changes: 409 still comes first, a check without `content` still answers 429 before 404, and the 429 body is unchanged.
- **Test:** the "3rd allowed, 4th 429" case now sends `content` with the 4th check and asserts it's saved (and stale), with no AI call and the count still 3. It failed before the fix.
