# Task 067: Writing Journal QA: test plan and end-to-end pass (D6KELE-106)

**Jira:** [D6KELE-106](https://dca-6301.atlassian.net/browse/D6KELE-106) (Task, 2 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** tasks 059–066

## Goal

Prove the journal works end to end before the end-of-sprint deploy, and file bugs for anything that doesn't.

## Scope

- **Test plan** `docs/tasks/067-journal-qa-plan.md`: a table of cases with steps, expected and actual results, and pass/fail. Same format as the signup QA (D6KELE-34) and matching QA (D6KELE-37) plans.
- **Cases:**
  - first visit: the privacy notice shows once;
  - no target language → profile prompt;
  - write, autosave, reload;
  - check a correct entry ("no corrections") and one with mistakes, with English and with Korean as the target;
  - edit after a check → stale label;
  - checks 1–3 allowed, the 4th blocked (UI and API 429);
  - 503 handling (temporarily set an invalid key locally, or block the request);
  - XP once per day and the streak counted (dashboard `practicedToday`, trend +1);
  - midnight rollover: today's entry becomes read-only history (change the user's `default_time_zone` to cross the date);
  - history pagination with more than 20 entries;
  - delete;
  - another user's entry id → 403 / "not found";
  - the dashboard recommendation and the quick link;
  - 360 px in English and Korean;
  - keyboard only;
  - reduced motion.
- **Data check:** confirm in MySQL that there is only one `JournalEntry` row per user per day, and that `journalChecks` matches the number of successful checks (failed AI calls not counted).
- **Privacy check:** log the gateway input in a local run and confirm it holds only the text, languages and level.

## Acceptance criteria

1. The test plan is committed with results. Every failure has a Jira bug linked to D6KELE-96.
2. No open Highest/High bugs at the end of the sprint, or the team explicitly accepts them.
3. The Korean UI copy has been sent to Dr. Kim, and his response is recorded.

## Refs

All journal tasks (059–066) · `docs/features/writing-journal.md` (task 059)
