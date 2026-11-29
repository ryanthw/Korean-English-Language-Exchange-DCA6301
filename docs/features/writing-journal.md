# Feature: Writing Journal

Not in the DDD or the Iteration Plan: requested by the client (Dr. Kim) after the latest tech demo. Epic [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96), Sprint 3, tasks 059–067.

> **User story:** As a language learner, I want to write a short daily journal entry in the language I'm learning and get AI feedback on my grammar, so that I can practice writing every day and learn from my mistakes.

Data: [data-model.md](../data-model.md) → `JournalEntry`. Endpoints: [api.md](../api.md) → "New endpoints — Writing Journal". Security: [security.md](../security.md). Screens: [design/ui-spec.md](../design/ui-spec.md) → "New screens". The correction format is the AI Tutor's ([ai-tutor.md](ai-tutor.md)), so the UI and the prompt rules carry over.

## Purpose

Give learners a short, daily **writing** practice that doesn't need a partner or a conversation: write a few sentences about the day in the **target language**, then get corrections and one encouraging comment in the **native language**. It complements the tutor (speaking and chat) and counts toward the same streak.

## Behavior

1. **One entry per user per local day** (team decision 2026-11-19). "Today" is the user's local date in `UserProfile.default_time_zone` (UTC if unset), computed per request with `localDate.js`, as for `UserDailyActivity`.
2. **Write.** The learner writes up to **1000 characters** (trimmed; 1 minimum). Saving a draft (`PUT /api/journal/today`) makes no AI call and doesn't count as practice. The first save creates today's entry and copies the profile's `target_language` onto it (`English` / `Korean`).
3. **Check.** `POST /api/journal/today/check` (optionally with the latest `content`, which is saved first) sends the entry to the LLM Gateway and stores, on the entry:
   - `correctedText`: the whole entry corrected, or `null` if nothing needs changing;
   - `feedback[]`: **at most 5** items `{ type: 'grammar' | 'vocabulary' | 'spelling', original, suggestion, note }` (the tutor's format; `vocabulary` = word choice);
   - `overallComment`: 1–2 encouraging sentences.
   The notes and the comment are in the learner's **native language**. The check uses the **entry's** target language, and the profile's native language and level at check time. So changing the profile's target language mid-day doesn't change today's entry.
4. **Re-checks.** Today's entry can be edited and **checked up to 3 times per local day** (counter `UserDailyActivity.journalChecks`, `AI_DAILY_JOURNAL_CHECKS`, default 3). The check after the limit gets 429 `scope: "user"`. A check that fails (AI busy or down) isn't counted. A re-check of unchanged text still counts. So on a **checked** entry the page disables Check until the text changes (`feedbackStale: true`); an entry that was never checked can always be checked.
5. **Stale feedback.** The server keeps `checkedContent` (the text at the last successful check). `feedbackStale = content !== checkedContent` on a checked entry. The UI shows the old feedback dimmed with a note until the next check.
6. **Past entries are read-only** (`editable: false`). At local midnight yesterday's entry becomes read-only:
   - a `PUT /today` after midnight creates the new day's entry (the editor's text carries over);
   - a `POST /today/check` without `content` when there's no entry today → 404.
   Changing the profile's time zone can create two entries on the same calendar day or skip a day. This is accepted, and is the same rule as the streak.
7. **Rewards** (team decision 2026-11-19, refined 2026-11-28 → J2):
   - The **first successful check of the local day** counts as practice: `UserDailyActivity.journalEntries` +1, for the **streak** and the dashboard **trends**.
   - It also gives **XP once per day**: `JOURNAL_DAILY_XP`, default 10, through the existing XP/level logic.
   - The once-a-day guard is the **day**, not the entry: XP and `journalEntries` are only added while today's `journalEntries` is 0, read under the row lock in the check transaction. So deleting today's entry and writing a new one can't earn XP twice.
   - Re-checks give nothing. Writing without checking gives nothing.
   - `JournalEntry.xpAwarded` records whether that entry's check earned the day's XP (for display).
8. **History.** `GET /api/journal/entries` lists every entry, **today's included**, newest first, as summaries (date, a 120-character preview, checked or not, the number of corrections), 20 per page with keyset pagination by date. `GET /api/journal/entries/:id` returns one entry with its saved feedback.
9. **Delete.** The owner can delete any of their entries, **today's included** (J2). Deleting **keeps** the streak and XP it earned (J1): `UserDailyActivity` isn't touched, and the activity happened. After deleting today's entry, the learner can write a new one today, with the checks left today, and it earns no second XP.
10. **Privacy notice** on the first visit and before the first check, until accepted (the tutor's mechanism, its own acknowledgement key). Text in security.md → "AI and voice privacy".

## LLM Gateway contract (server)

`llmGateway.generateJournalFeedback({ text, targetLanguage, nativeLanguage, level })` → `{ correctedText, feedback, overallComment, tokenCount, model }` (task 061, D6KELE-100).

- `text` is the entry. It is sent **only as the user turn**, never in the system instruction, and the instruction tells the model to treat it as data, not instructions.
- The system instruction (`tutorPrompts.buildJournalInstruction`) asks the model to:
  - correct only real errors in the target language, keeping the learner's meaning and voice;
  - write notes and the comment in the native language (`feedbackLanguage`);
  - match the explanations to the level.
- Nothing else is sent: no ids, names, emails or other profile fields.
- Same structured-output schema approach (zod → `responseJsonSchema`, `feedbackItemSchema` reused, trimmed to 5), the same models, fallback, 10 s budget and error mapping as the tutor (`run()`): 429 `RATE_LIMITED` `scope: "service"`, 503 `AI_UNAVAILABLE`.

## Non-functional requirements

| Requirement | Target |
|---|---|
| Check latency (request → response) | Like a tutor turn: ≤ 3 s typical, 10 s gateway budget |
| Cost | Gemini free tier only. **3 checks per user per local day**, separate from the tutor's 50 messages and 20 other calls. `JournalEntry.tokenCount` records the last check for measuring real use |
| Privacy | Only the entry text + target/native language + level reach Gemini (security.md). Entries are visible to their owner only |
| i18n | Every UI string through `t('English', '한국어')`. Korean copy reviewed by Dr. Kim before release. `targetLanguage` is never hard-coded |
| Accessibility | 360 px with no horizontal scroll. Corrections are never shown by color alone (icon + label) |

## Team decisions

- **2026-11-19 (Ryan):** one entry per user per local day; edit and re-check up to 3 times that day; past entries read-only. The first successful check of the day counts for the streak and trends and gives XP once per day (default 10); re-checks give nothing.
- **2026-11-28 (ticket owner, task 059 review):**
  - **J1:** deleting an entry keeps its streak and XP.
  - **J2:** today's entry can be deleted; the once-a-day XP and practice guard is today's `UserDailyActivity.journalEntries`, not the entry.
  - Behaviors B1–B6 in the [task 059 plan](../tasks/059-journal-spec-plan.md) accepted (items 3, 4, 6, 8 above).
- `TODO(team)`: a navigation item for the journal (task 066 adds none; six bottom-nav items is the limit at 360 px).

## Acceptance (feature level)

- A learner with a target language set can write today's entry, check it, see the correction, the notes (in their native language) and the comment, edit and re-check up to 3 times, and find the entry in history.
- The first check of the day gives `JOURNAL_DAILY_XP` once and keeps the streak (`practicedToday: true`, +1 activity in today's trend point). Re-checks, and a new entry after deleting today's, give no more XP.
- A profile without a target language gets 409 `PROFILE_INCOMPLETE` on check, and the page links to the profile editor.
- Another logged-in user gets 403 on the entry's endpoints. A logged-out client gets 401.
- Names, emails and other profile fields never appear in a Gemini request (verified by a test on the gateway input). `userId`, `tokenCount`, `model` and `checkedContent` never appear in an API response.
