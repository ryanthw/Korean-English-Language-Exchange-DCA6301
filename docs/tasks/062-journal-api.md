# Task 062: Journal API: service, controller and routes with daily check limits (D6KELE-101)

**Jira:** [D6KELE-101](https://dca-6301.atlassian.net/browse/D6KELE-101) (Task, 5 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** tasks 059 (contract), 060 (schema), 061 (gateway)

## Goal

The endpoints in the task 059 contract: save today's entry, check it with the AI within a daily limit, and list, read and delete entries (today's included; deleting keeps the streak and XP: task 059, J1/J2).

## Files

- `src/route/journalRoutes.js`, mounted in `route/api.js` with `app.use('/api/journal', journalRoutes)`. `app.js` already applies `requireAuth` and the origin check.
- `src/controller/journalController.js`: zod validation, the HTTP mapping and the error body `{ message, code, details? }`.
- `src/Service/journalService.js`: the logic, with its pure helpers exported for tests.

## Service outline

```js
export const MAX_JOURNAL_CHARS = 1000;
export function journalDateFor(timeZone, at = new Date())          // the local date via localDate.js
export function toEntryDto(row, today)                             // adds feedbackStale and editable; never returns userId, tokenCount or model
export async function getToday(userId)                             // → { date, entry | null, checksRemaining }
export async function saveToday(userId, content)                   // upsert on (userId, entryDate); targetLanguage from the profile
export async function checkToday(userId, { content } = {})         // see the flow below
export async function listEntries(userId, { before, limit = 20 })  // keyset pagination by entryDate DESC; limit ≤ 50
export async function getEntry(userId, id)                         // 404, or 403 if someone else's
export async function deleteEntry(userId, id)
```

## Check flow

This mirrors the tutor's D9: check the limit before the AI call, and count after.

1. Load the profile (`target_language`, `native_language`, `target_language_proficiency`, `default_time_zone`). With no target language → 409 `PROFILE_INCOMPLETE`.
2. Check the allowance. Add the kind `journal` to `tutorLimits.js`: `AI_LIMIT_COUNTERS.journal = 'journalChecks'`, env `AI_DAILY_JOURNAL_CHECKS`, default **3**. Over the limit → 429 `RATE_LIMITED` with `scope: 'user'` and `retryAfterSeconds` to local midnight.
3. If `content` was given, save it first. No entry today → 404.
4. Call `llmGateway.generateJournalFeedback({ text, targetLanguage, nativeLanguage, level })` **outside** the transaction.
5. In one transaction:
   - update the entry (`correctedText`, `feedback`, `overallComment`, `checkedContent = content`, `checkedAt`, `checkCount + 1`, `tokenCount`, `model`);
   - `recordActivity(userId, { journalChecks: 1 })`;
   - call the reward hook from task 063 (first check of the day only).

   Return `{ entry, checksRemaining, xpAwarded }`.
6. `LlmError` maps to its status (429 `scope: 'service'` / 503). A failed AI call is **not** counted.

**Authorization:** `req.user.id` only; any `userId` in the request is ignored. Someone else's entry → **403** (`security.md`, as for tutor sessions).

## Tests

- **`test/journalService.test.js`:** the pure helpers (`toEntryDto`, the stale and editable flags, the local date at time-zone edges).
- **`test/journalController.test.js`**, with a fake service and gateway:
  - validation 400s;
  - 403 / 404;
  - 409;
  - 429 user vs service;
  - 503 not counted;
  - the third check allowed, the fourth gets 429.
- **DB test (`TZ=UTC`):** the upsert keeps one row per day, and a re-check updates in place.

**Out of scope:** the streak/XP rules (task 063 fills in the hook), and the frontend.

## Acceptance criteria

1. Every endpoint matches the contract in `docs/api.md` (status codes, camelCase, error codes).
2. The limit is stored in MySQL, survives a restart, and works across processes.
3. No profile field other than the languages and level reaches the gateway (a test asserts the gateway input).
4. `api.md` → AI rate limiting lists `POST /api/journal/today/check` in the `journal` bucket.
5. `cd GG/Backend && npm run verify && npm run lint` pass. Tests in the same commit. DB tests run with `TZ=UTC`.

## Refs

Patterns to copy: `src/route/tutorRoutes.js`, `src/controller/tutorController.js`, `src/Service/tutorService.js`, `src/Service/tutorLimits.js`, `src/middleware/aiLimit.js` · `docs/api.md` → Conventions, AI rate limiting
