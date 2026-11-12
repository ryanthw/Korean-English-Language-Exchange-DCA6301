# Task 031 plan — AI Tutor: vocabulary, end of session, recap and bonus XP

Status: **approved by the ticket owner (Davis Ryan), 2026-11-08: all recommendations (D1–D7) as written.** Implemented on `task/031-tutor-vocabulary-summary`.

Task: [031-tutor-vocabulary-summary.md](031-tutor-vocabulary-summary.md) · Jira D6KELE-32

## What the code does today (findings)

Read from `task/026-tutor-backend` (PR #31), which this branch is based on.

1. **No schema change is needed.** `TutorVocabulary`, `TutorSession.summary`, `aiOtherCalls`, `tutorXpEarned` and the bonus config keys all exist. There is no migration in this task.
2. **`sendMessage` discards two gateway fields.** `newVocabulary` is passed through to the response and never stored. `usedVocabulary` is ignored.
3. **The gateway doesn't limit vocabulary sizes.** `vocabularySchema` only requires `term` to be non-empty, and `translation` may be empty. The columns are `VARCHAR(100)` and `VARCHAR(255)`. A long term from the model would fail the insert, roll back the transaction and lose a learner's message after the AI call succeeded (D3).
4. **`tips` has no minimum.** `sessionSummarySchema` accepts `tips: []`, but AC2 and section 5 require 1–2 tips (D1).
5. **The `term` unique key is case- and accent-insensitive** (`utf8mb4_unicode_ci`). `Coffee` and `coffee` land on one row, which is what we want, but the code must not assume an exact match. Korean text also needs NFC normalization, so the same word in a different Unicode form isn't stored twice.
6. **`startSession` also receives `newVocabulary`** for the opening line and drops it. The ticket only covers `sendMessage` (D5).
7. **Spec gaps:**
   - section 5.1 asks for "a fixed encouraging tip per language" but gives no text (D1);
   - api.md lists 401, 403 and 409 for `/end`, but the task also needs 404, 429 and 503;
   - section 5.1 and 6.2 still show G7 as `TODO(team)`, although the ticket now decides it as (a).
8. **D6KELE-63 expects a level-up celebration**, but `/end` returns only `{ session }`, with no level information (D6).
9. **`/end` must lock rows in the same order as `sendMessage`** (session → today's activity → account) to avoid deadlocks between the two.

## Decisions

D1, D2, D5 and D6 affect copy, the API, or what learners see, so AGENTS.md asks for a team answer. D3 and D4 are listed because they affect stored data.

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | The fixed tip's text, used when there is no feedback **or** the model returns no tips | (a) The drafts below, in the learner's feedback language, recorded in section 5.1. (b) Different copy from the team | **(a).** The Korean is a draft and joins Dr. Kim's review. The text doesn't claim there were no corrections, because the fallback can also run when the session had some. EN: "Great work practicing today! Next time, try longer sentences or a new topic." KO: "오늘 연습 정말 잘했어요! 다음에는 더 긴 문장이나 새로운 주제에 도전해 보세요." |
| D2 | `/end` when the summary call can't run (daily limit, Gemini down). **Changed in PR #38 review (R2): now (b)** | (a) Return the 429/503. Nothing changes, the session stays `active`, and the learner can retry. (b) Complete the session with a recap that has no AI part | **(a).** AC6 requires the 429, and it matches `/messages`. The cost: a learner over the limit can't finish a session with feedback until the next local day, and any bonus lands on that day |
| D3 | Unusable vocabulary from the model (blank term or translation, term > 100 or translation > 255 characters) | (a) Skip that item and log a warning without its content. (b) Truncate it. (c) Tighten the gateway schema, which would retry or fail the whole turn | **(a).** A cut-off word is wrong to teach, and one bad word shouldn't lose a turn. (c) is also outside this ticket (D6KELE-8) |
| D4 | Details of an abandoned session | Set `endedAt`, award no bonus, and record no `aiOtherCalls`. With `saveHistory=false`, also delete the opening message | **As listed.** AC4 says no rows remain, with no exception for empty sessions |
| D5 | Vocabulary in the tutor's opening line | (a) Don't store it, as the ticket scopes vocabulary to `sendMessage`. (b) Store it too | **(a).** Keeps to the ticket. The cost: those words appear in neither the list nor the recap, and can't be marked mastered until they're reported again |
| D6 | How D6KELE-63 detects a level-up | (a) Keep `/end` as `{ session }`; the frontend compares the level before and after. (b) Add a level field to the `/end` response | **(a).** No contract change. The frontend can already read the level from `learning.level` in `GET /api/dashboard/summary` (`dashboardApi.ts`). It should read the level when the session starts, because per-message XP can also cause a level-up, and compare after `/end`. Reopening a session from history then doesn't celebrate again. Tell the D6KELE-63 owner |
| D7 | Two `/end` requests at the same moment | (a) Both may call the AI; the transaction re-checks `active` under the lock, so the second gets 409 and only one recap, bonus and counter are saved. (b) Claim the session before the call, which needs a new status | **(a).** Same trade-off as task 026 D9, with no schema change. Only one result is saved, but a double submit can use one extra Gemini call. The frontend should disable the button while waiting |

## Implementation details (my call, listed for the report)

**Vocabulary helpers in `tutorService.js`**

- `cleanVocabulary(items)` (pure): trims, applies NFC, drops unusable items (D3), removes duplicates case-insensitively within a turn, and sorts by term so concurrent transactions take locks in a consistent order.
- `buildVocabularyUpsert(...)` (pure, same pattern as `dailyActivityService.buildUpsert`): `INSERT … ON DUPLICATE KEY UPDATE timesSeen = timesSeen + 1, lastSeenAt = ?, updatedAt = ?`.
  - `sessionId` and `translation` keep their first values. `mastered` isn't touched, so seeing a word again doesn't undo mastery.
- **Mastery runs before the upsert in the same turn.** A word first introduced in this turn can't be mastered by this turn, matching "on a later turn" in AC1.
  - It's an `UPDATE` scoped to `userId`, the session's `targetLanguage` and the cleaned terms, so it can't create a row. It isn't limited to the current session, as the ticket says "the user already has that term".
- Both run inside the existing transaction, after the session lock.

**`endSession(userId, rawId, { at })`**

1. `ownedSession` (404/403), then 409 if not `active`.
2. Load this session's learner-message `feedback`.
3. If `messageCount > 0` and there's at least one feedback item: `checkAiAllowance(userId, 'other', { at })`, then `generateSessionSummary` with the session's language and level and `feedbackLanguage(...)`. No transaction is open. Empty and no-feedback sessions make no call, so they can never get this 429.
4. One transaction:
   - lock the session and re-check `active`;
   - lock today's activity row and work out the bonus (pure `sessionBonusXp(messageCount, tutorXpToday, config)`);
   - with 0 learner messages on the locked row → `abandoned`, `summary = null`;
   - otherwise recount corrections and read the words under the lock, then build the recap (pure `buildRecap`) with `stats.xpEarned` **including the bonus**;
   - update the session, `addAccountXp`, and `recordActivity({ xpEarned, tutorXpEarned, aiOtherCalls })`, with `aiOtherCalls: 1` only if the AI was called;
   - **last**, delete the messages if the locked row has `saveHistory = false` (section 5.1 order).
5. Return `{ session: shapeSession(...) }`.

If a message commits between steps 2 and 4, the locked row's counts win. The recap's counts stay exact, and if no AI call was made its AI part falls back to `commonMistakes: []` and the fixed tip.

**Recap details**

- `scenario` is `{ slug, titleEn, titleKo }` or `null`, as in section 5.2 (no `id`).
- `corrections` always has all three keys.
- `newVocabulary` is rows with this `sessionId`, up to 10, newest first (`lastSeenAt`, then `id`), as `{ term, translation, timesSeen }`.

**`GET /api/tutor/vocabulary`**

- Caller's rows, newest first, shaped `{ term, translation, language, timesSeen, mastered, lastSeenAt }` per api.md. Never `id`, `userId` or `sessionId`.
- `mastered=true|false` filters. Any other value is ignored, like `parsePage`, because api.md lists only 401 for this route.
- No paging: api.md doesn't define any, and the daily limit caps growth at about 150 words a day.
- Both languages are returned; each row has `language`, which D6KELE-63 displays.

**Docs**

- api.md: `/end` errors (add 404, 429, 503).
- ai-tutor.md and data-model.md: link the implementation and remove "written by D6KELE-32"-style future wording.
- tutor-scenarios.md: G7 marked decided, with the fixed tip text in 5.1.

## Steps and tests

Each step includes its tests in the same commit.

1. **Vocabulary on each turn.**
   - Unit (`tutorService.test.js`): `cleanVocabulary` (blank, over-long, duplicates, NFC); `buildVocabularyUpsert`.
   - HTTP/DB (`tutor.http.test.js`):
     - a term seen twice → one row, `timesSeen = 2`, first `sessionId` kept (AC1);
     - `usedVocabulary` on a later turn → `mastered = true` (AC1);
     - a term in both lists in one turn → not mastered;
     - an unknown term in `usedVocabulary` → no row created;
     - another user's same term is unaffected;
     - a 101-character term → the turn still succeeds and the word is skipped.
2. **`GET /vocabulary`.** 401 logged out, only the caller's rows, each filter value, an invalid filter ignored, exact response keys (AC5).
3. **`POST /end`.**
   - Unit: `sessionBonusXp` (4, 5, trimmed, cap reached); `buildRecap` (shape matches 5.2, duration rounding, all correction keys, the 10-word limit, an empty `tips` falls back to the fixed tip).
   - HTTP/DB with `generateSessionSummary` stubbed:
     - the recap format with exactly 1 gateway call (AC2);
     - empty session → 0 calls, `abandoned`, `summary = null`, `aiOtherCalls` unchanged (AC2);
     - no feedback → 0 calls, `completed`, the fixed tip in each language;
     - second `/end` → 409 and no second bonus (AC2);
     - 5 messages → +10, 4 → none, near the cap → trimmed, at the cap → 0, checked on the session, `useraccount.xp`, `tutorXpEarned` and `xpEarned` (AC3);
     - level-up from the bonus;
     - `saveHistory=false` → no message rows, counts and recap kept, including an empty session (AC4);
     - another user → 403, unknown → 404, logged out → 401 (AC5);
     - `aiOtherCalls = 20` → 429 `RATE_LIMITED` with `scope: "user"`, 0 calls, session still `active` (AC6);
     - a no-feedback session at the limit still ends;
     - gateway `LlmError` → passed through, nothing changed, and retrying works (D2);
     - a stale-state case for D7's re-check, by ending the session from inside the stubbed gateway call → 409 and one bonus only;
     - responses contain no internal fields.
4. **Docs.**
5. **Checks.**
   - `npm run verify` with and without the DB, and `npm run lint`.
   - DB cases on MySQL 8 in a throwaway container, so the local DB isn't touched.
   - As in task 026, break the service on purpose in a throwaway copy (no owner check, no re-check, bonus without the cap, delete before the recap, mastery after the upsert) and confirm a test fails for each.
   - A real Gemini call only if a dev key is available; otherwise the report will say it wasn't run.

## Risks

- **Stacked on #30 and #31.** The PR diff shows their commits until they merge, and changes there may need merging in. Merge them first if possible.
- **Mastery depends on the model's reports** (G3). Its exact-term output hasn't been tested with real Gemini, and D6KELE-27 hasn't tested the prompts. An inexact term simply doesn't match, so mastery can be missed but no row is created.
- **Prompt text is still a draft** until Dr. Kim's review.

## Problems found outside this ticket (not fixing them here)

For the D6KELE-12 owner to decide:

1. **`saveHistory=false` messages stay forever if a session is never ended.** Nothing closes old `active` sessions, and this is a privacy promise in Behavior 7.
2. **`PATCH saveHistory=false` works on an ended session but deletes nothing.** The flag then says "not saved" while the rows remain, and D6KELE-63 uses that flag for **View conversation**.
3. **The summary call's `tokenCount` isn't stored anywhere.** `TutorMessage.tokenCount` is the only place for it, so that usage won't appear in quota measurements.

For the team (development setup):

4. **The app and migrations ignore `DB_PORT`.** A test database on another port isn't reachable that way, and the setting silently falls through to 3306, which can be a developer's real local database.
5. **`npm run migrate` crashes on Node 26**, while loading `.sequelizerc` (`require is not defined in ES module scope`). `.node-version` pins Node 22, and `engines` (`>=22`) allows 26.

## Changes during implementation

1. **The `/messages` response now returns the cleaned `newVocabulary`**, not the model's raw list, so the UI never shows a word that was skipped (D3). The shape is unchanged, and the model's order is kept.
2. **The word limit is counted in characters, not UTF-16 units**, to match MySQL's `VARCHAR`.
3. **The bonus row lock is only taken when the session can earn a bonus.** The lock order stays session → today's activity → account.

## Results

- **Database setup:** MySQL 8 and Node 22 (`.node-version`) in throwaway containers on a private Docker network, with no port published. Imported `database-import-all-in-one.sql`, then ran `npm run migrate`. There are no migrations in this task. The local database wasn't used.
- **Baseline before any change:** 630 tests, 629 pass, 0 fail, 1 skip; lint clean.
- **`npm run verify` with the DB:** 227/227 files parse; **685 tests: 685 pass, 0 fail, 0 skip.** The baseline's skip is the existing identity-guard test that depends on sample data (see task 026).
- **`npm run verify` without the DB:** 227/227 files parse; **495 tests: 495 pass.**
- **`npm run lint`:** no errors or warnings.
- **Stability:** the tutor test files passed 3 runs in a row, including simultaneous-turn and simultaneous-`/end` cases.
- **Test strength:** I broke `tutorService.js` on purpose in a throwaway copy, in 34 different ways. **Every one made a test fail.** One first survived (recap words from every session): the 10-word limit was hiding it, so that test was split in two.
- **Acceptance criteria:** AC1–AC7 each have tests in `test/tutor.http.test.js` and `test/tutorService.test.js`.
- **Not run:**
  - a real Gemini call: the gateway is stubbed in every test, so the prompts and the model's `usedVocabulary` reporting are untested with the real model;
  - a browser check: this ticket has no frontend.

## Review changes (PR #38, Brock's review)

Brock's review asked for 8 changes, all in `tutorService.js`. Status: **approved by Davis on 2026-11-12, with every recommendation**. Implemented; see "Review results" below.

### Findings

| # | Comment | Verdict |
|---|---|---|
| R1 | Deadlock on the first activity of the day (`findOne … FOR UPDATE` on a missing `UserDailyActivity` row, then an INSERT in the same transaction) | **Real.** Under REPEATABLE READ, both transactions take gap locks, which don't conflict with each other. Then each one's INSERT waits on the other's gap lock, and InnoDB aborts one with a deadlock. **`sendMessage` has the same pattern** (task 026 code, line ~491), so two quick turns at the start of a learner's day can deadlock too. |
| R2 | An AI failure or the daily limit blocks `/end` | **Real, and it's D2.** AC6 requires the 429, so changing it changes the ticket. |
| R3 | Bad stored feedback breaks every `/end` (`null` item, `'constructor' in counts`) | **Real.** A `null` item also makes the gateway's `feedbackItems.map(({ type }) …)` throw. |
| R4 | The AI half and the counts can come from different reads | **Real** when a message lands between the read and the lock. |
| R5 | A race loser's AI call isn't counted in `aiOtherCalls` | **Real.** The impact is small, but it's quota that isn't counted. |
| R6 | Recap words use `sessionId`, which is only the session where each word was *first* seen | **Real.** A session that only repeats known words shows an empty list. |
| R7a | Collation makes `cafe` master `café` | **Not a bug in practice.** The unique key `(userId, term, language)` uses the same `utf8mb4_unicode_ci` collation, so `cafe` and `café` can't both be stored: they are already one row. Mastery matches the same row the upsert would. I'll document this rather than change it. |
| R7b | `usedVocabulary` isn't checked against what the learner wrote | **Real.** The model can mark words mastered that the learner never used. |
| R8 | Feedback is read twice and the lock is held longer | **Valid minor point.** It's fixed by R4. I'll leave the separate profile lookup inside `recordActivity` alone, because it's a shared function. |

### Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| R1 | Avoiding the deadlock | (a) Create today's row first with `INSERT … ON DUPLICATE KEY UPDATE id = id`, which takes a record lock and no gap lock, then read it `FOR UPDATE`. Use one helper in both `sendMessage` and `endSession`. (b) Retry the transaction on a deadlock error | **(a), in both functions.** It removes the cause and keeps the lock order (session → activity → account). The row is only created when XP or a bonus will be written to it anyway, so it never leaves an extra row. Zero rows don't count toward streaks either (`streakService` checks for counters > 0). A DB test runs two transactions in the deadlock order and checks that both commit. |
| R2 | `/end` when the summary call can't run | (a) Keep D2: return the 429 or 503. (b) Over the limit or on an AI error, still complete the session, with no `commonMistakes` and the fixed tip; AC6 changes to "makes no AI call and completes the session". (c) Fall back only on AI errors (Gemini down), and keep the 429 for the limit | **(b).** It's Brock's point: the learner shouldn't be stuck, and the fallback costs no quota. **It changes AC6 and the documented D2**, so you need to approve it, and ideally the team. If you'd rather keep the AC as written, choose (c), which fixes the outage case only. |
| R3 | Bad feedback items | `feedbackItemsOf` keeps only plain objects, and `countCorrections` uses `Object.hasOwn` | Do it. |
| R4 + R8 | AI half vs counts | Save `messageCount` before the AI call. Under the lock, if it hasn't changed, reuse the first read (no second read). If it has changed, read again, and if new feedback arrived, drop the AI half (fixed tip, no `commonMistakes`) so the recap never mixes the two | Do it. The other options are another AI call inside the lock (no) or a 409 asking the learner to retry (worse UX). |
| R5 | Counting the AI call | Record `aiOtherCalls: 1` in its own write right after the summary call succeeds, outside the main transaction, so a race loser's call counts too | Do it. Failed calls still don't count, as in D9. |
| R6 | Which words go in the recap | (a) Words of this user and language with `lastSeenAt` between `session.startedAt` and the end time, no migration. (b) A new `lastSessionId` column, set on every upsert (migration). (c) A session↔word join table (migration) | **(a).** It includes repeats (with `timesSeen`), and words whose first session was deleted. The recap is saved when the session ends, so later sessions don't change it. The trade-off: two sessions open in the same language at the same time would share words. That's rare, and the recap is only a summary. (b) is exact if the team wants it. |
| R7b | Checking `usedVocabulary` | (a) A term only counts if it appears in the learner's message (NFC, ignoring case). For a Korean term in dictionary form ending in `다`, drop the `다` and look for the stem (`먹다` → `먹`, which matches `먹었어요`). (b) Keep trusting the model | **(a).** It blocks made-up mastery. The cost: irregular verbs (`듣다` → `들어요`) won't be mastered until the learner uses a regular form, and short English terms can match inside longer words (`cat` in `category`). Missing a mastery is safer than a false one. |

### Steps and tests

1. R3: pure fixes and unit tests in `tutorService.test.js` (null, string and `constructor` items).
2. R1: helper `lockTodayActivity`, used in both functions. DB test: two transactions, no row yet, each taking the lock and then writing, and both commit. Run it against `origin/main`'s code first to show the deadlock happens.
3. R5 and R4/R8: restructure `endSession`. HTTP tests: a message saved between the AI call and the lock (stub the gateway to post a message before it returns) gives the fixed tip and consistent counts; two `/end` requests at once make 2 AI calls and record `aiOtherCalls` 2.
4. R6: the recap word query plus tests (a session with only repeat words; a word whose first session was deleted).
5. R7b: the mastery check plus tests (a word the model reported but the learner didn't use stays unmastered; `먹다` mastered by `먹었어요`).
6. R2: as decided, plus updated tests for AC6.
7. Docs: `ai-tutor.md` / `tutor-scenarios.md` / this plan's D2 if R2 changes; the collation note for R7a.
8. Verify: `npm run verify` with and without the DB, `npm run lint`, and the mutation check on the changed code.

Then: one commit per group, push to the same branch, and reply to each of Brock's comments with what changed.

### Review results

**Change during implementation (R1).** The first fix (create today's row with `INSERT … ON DUPLICATE KEY UPDATE`, then lock it) made the existing simultaneous-turns test deadlock. Every insert into `UserDailyActivity` takes a shared lock on the `useraccount` row for its foreign key check. A transaction waiting on the activity row held that shared lock, and the holder then needed the account row to add XP. The fix that shipped locks the account row first (`lockTodayActivity`). The lock order is now **session → account → today's activity**, and one user's tutor writes queue on the account row. With that order the pre-insert wasn't needed, and a mutation test confirmed it, so it was removed. The same order also prevents an older deadlock between a session start (its `TutorSession` insert takes the shared account lock) and a message.

- **Deadlock proof:** `test/tutorDailyLock.db.test.js` runs the old pattern in a fixed order and gets MySQL's deadlock. The new HTTP test (four first turns of the day, a session start and an `/end` at once, with no activity row) **failed 3 out of 3 runs on the old `tutorService.js`** (deadlocks in messages, start and end), and passes on the new one.
- **`npm run verify` with the DB (MySQL 8, Node 22, throwaway containers):** 228/228 files parse; **702 tests, 0 fail**, 3 runs in a row. One run skipped 0 tests and two runs skipped 1: the existing sample-data identity test (`removeTrueFriend`), unrelated to this work.
- **`npm run verify` without the DB:** **499 tests, 499 pass.**
- **`npm run lint`:** no errors or warnings.
- **Mutation check:** I broke 16 parts of the new code in a throwaway copy. A test failed for 15 of them. The one that survived is the `FOR UPDATE` on the activity row, which is now covered by the account lock. I kept it as a cheap guard on the daily XP cap.
- **Not run:** a real Gemini call. As before, the gateway is stubbed in every test.
