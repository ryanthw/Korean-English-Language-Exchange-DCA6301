# Plan: Task 059, Writing Journal spec and contracts (D6KELE-98)

**Status:** agent-proposed 2026-11-28. Ticket owner (Ryan Walker) decided 2026-11-28: **J1 (a)** keep streak and XP on delete; **J2 (a)** today's entry can be deleted, and the once-a-day XP/streak guard is today's `UserDailyActivity.journalEntries`. B1–B6 accepted as proposed. Plan approved 2026-11-28. Branch `task/059-journal-spec`.

**Ticket:** [D6KELE-98](https://dca-6301.atlassian.net/browse/D6KELE-98) · task file [059-journal-spec.md](059-journal-spec.md). Docs only. **Blocks** tasks 060–067. **Already built against it:** PR #66 (task 064, journal page) copies the contract's types into `GG/Frontend/src/api/journalApi.ts`. This plan keeps those shapes exactly, so PR #66 needs no change.

## Files

| File | Change |
|---|---|
| `docs/features/writing-journal.md` (new) | Same sections as `ai-tutor.md`: Purpose (user story, professor request, not in the DDD), Behavior (numbered, including B1–B6 below), LLM Gateway contract (`generateJournalFeedback`, from task 061), Non-functional requirements (latency like the tutor, free tier, privacy, i18n), Team decisions (2026-11-19 + this review), Acceptance (feature level) |
| `docs/data-model.md` | `JournalEntry` table (columns from task 060, incl. `checkedContent` for `feedbackStale` and `xpAwarded`), and `journalChecks` / `journalEntries` added to the `UserDailyActivity` section (`journalEntries` counts as practice; `journalChecks` doesn't) |
| `docs/api.md` | "New endpoints — Writing Journal": the 6-route table, the `JournalEntry` / `JournalEntrySummary` / `JournalFeedbackItem` objects (never `userId`, `tokenCount`, `model`, `checkedContent`), `PROFILE_INCOMPLETE` (409) added to the codes list in Conventions. "AI rate limiting": a third bucket `journal` (`POST /api/journal/today/check`, 3 per local day, `AI_DAILY_JOURNAL_CHECKS`, counter `UserDailyActivity.journalChecks`) |
| `docs/security.md` | Authorization table row: "Journal entries → owner only (`JournalEntry.userId`) → otherwise **403**". AI and voice privacy: data minimization for the journal (entry text + target/native language + level only), and a journal row in the Notices table (English draft from the ticket, Korean from PR #66's plan marked "pending Dr. Kim") |
| `docs/design/ui-spec.md` | "New screens": `/journal`, `/journal/history`, `/journal/:id`. Note: no new bottom-nav item (task 066), `TODO(team)` if wanted later |
| `docs/features/home-dashboard.md` | One line each in the streak and trends rules: a checked journal entry counts (`journalEntries`). Task 063 owns the code |
| `docs/README.md` | Index row for `features/writing-journal.md`; Goals row "Daily writing practice (professor request after the tech demo, not in the DDD)"; Differences row: the journal isn't in the DDD or the IP |

## Decisions for the ticket owner (recommendation first)

| # | Question | Options | Recommendation |
|---|---|---|---|
| J1 | Does a deleted entry keep the streak and XP it earned? (the ticket's `TODO(team)`) | (a) Keep: the activity happened; `UserDailyActivity` isn't touched on delete. (b) Remove: decrement `journalEntries` and take the XP back | **(a)**, as the ticket recommends. Taking XP back could drop a level, and streaks would change after the fact |
| J2 | Can **today's** entry be deleted, and if so, can a new entry today earn XP again? Today the XP guard in task 063 is `entry.xpAwarded`, which is on the row, so: write → check (+10 XP) → delete → write → check (+10 XP), up to the 3 daily checks (30 XP/day) | (a) Today's entry can be deleted, and the once-a-day guard moves to the day: XP and `journalEntries` only when today's `UserDailyActivity.journalEntries` is 0 (read under the row lock). `xpAwarded` stays on the entry for display. (b) Only past entries can be deleted (`DELETE` on today's → 409). (c) Allow it and accept up to 30 XP/day | **(a).** Deleting a bad entry and starting over is a reasonable thing to want, and the guard belongs to the day anyway (the decision is "XP once per day"). Small change to task 063's hook; I'll update tasks 060/063 text in the same PR |

## Proposed behaviors (documented in the spec unless you object)

- **B1 Day boundary.** "Today" is computed per request from `UserProfile.default_time_zone` (UTC if unset), with `localDate.js` like `UserDailyActivity`. At local midnight yesterday's entry becomes read-only. A `PUT /today` after midnight creates the new day's entry (the editor's text carries over); a `POST /today/check` with no `content` and no entry today → 404.
- **B2 Time-zone change.** Changing the profile zone can make two entries on the "same" calendar day or skip one. Accepted; same rule as the streak.
- **B3 Target language.** Copied onto the entry at first save. Checks use the entry's language, so changing the profile mid-day doesn't change today's entry. The native language and level come from the profile at check time.
- **B4 Re-checking unchanged text** counts as a check (the server doesn't compare). The page should disable Check while the feedback isn't stale; I'll check what PR #66 does and note it in the review if not.
- **B5 History includes today.** `GET /entries` lists every entry, today's included (`editable: true` on read).
- **B6 Other users' entries** → 403, as in the ticket and the tutor (ids are sequential, so this reveals that an id exists; same trade-off the tutor accepted).

## Acceptance check (task file)

1. Every doc in the table updated, new doc linked from `README.md`.
2. Contract matches api.md Conventions: identity from the session, `{ message, code, details? }`, zod 400 with `details`, camelCase. Diffed against `journalApi.ts` in PR #66: same field names and types.
3. Remaining open questions marked `TODO(team)` (after this review: the nav item, and anything you defer).
4. Doc PR reviewed by the team before tasks 060–063 start.

## Verification

Docs only: links resolve (`README` index, cross-links between the feature doc, `api.md`, `data-model.md`, `security.md`), markdown tables render on GitHub. No code checks apply; I'll say so in the PR.

## Results (2026-11-28)

- New `features/writing-journal.md`. Updated `data-model.md` (`JournalEntry`, the two counters), `api.md` (the Writing Journal section, `PROFILE_INCOMPLETE`, the journal bucket), `security.md` (authorization row, data minimization, notice row with the Korean from PR #66 marked pending Dr. Kim), `design/ui-spec.md` (3 screens, the nav note), `features/home-dashboard.md` (streak and activity rules, marked planned for task 063), `README.md` (index, goals, differences row 8).
- J1/J2 carried into the downstream task files: 060 (`xpAwarded` is display; the guard is the day), 062 (delete includes today's), 063 (hook pseudo-code guards on today's `journalEntries` under a row lock, plus a DB test and AC3).
- Contract check against PR #66's `GG/Frontend/src/api/journalApi.ts`: same types, field names and endpoints, so PR #66 needs no contract change. **One behavior gap (B4):** PR #66's Check button isn't disabled while the feedback is fresh (`JournalEditor.tsx:73` checks `empty || checking || outOfChecks || readOnly`), so a learner can spend a check on unchanged text. To raise on PR #66. api.md adds that `before` is exclusive and `limit` ≤ 50 (task 062's text).
- Open: `TODO(team)` the journal nav item. Korean notice copy pending Dr. Kim.
- Docs only: no code checks apply. Relative links checked with a script (below).
