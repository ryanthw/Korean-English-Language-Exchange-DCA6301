# Task 059: Writing Journal spec and contracts (D6KELE-98)

**Jira:** [D6KELE-98](https://dca-6301.atlassian.net/browse/D6KELE-98) (Task, 2 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Blocks:** tasks 060–067

## Goal

The Writing Journal was requested by the professor after the latest tech demo and isn't in the DDD. Write the spec first, so that tasks 060–067 implement a reviewed contract instead of making design decisions in code.

## Feature summary

Once a day the learner writes a short entry (up to 1000 characters) in their **target language**. They press **Check** and Gemini, through the existing LLM Gateway, returns:
- a corrected version;
- up to 5 corrections (`grammar` / `vocabulary` / `spelling`), each with a note;
- one encouraging overall comment.

The notes and comment are in the learner's **native language**. The correction format is the AI Tutor's, so the UI and the prompt rules carry over.

## Team decisions (Ryan, 2026-11-19)

1. **One entry per user per local day** (unique `userId` + `entryDate`). Today's entry can be edited and **re-checked up to 3 times that day** (daily counter `journalChecks`, env `AI_DAILY_JOURNAL_CHECKS`, default 3). Past entries are read-only.
2. **Rewards:** the first successful check of the day counts as practice for the **streak and dashboard trends** and gives **XP once per day** (env `JOURNAL_DAILY_XP`, default 10). Re-checks give nothing.

## Scope

- **New `docs/features/writing-journal.md`**, with the same structure as `ai-tutor.md`:
  - the user story and the decisions above;
  - behavior: today is editable, past entries are read-only, and an edit after a check marks the feedback as stale;
  - the feedback format, the UI states, privacy and the acceptance criteria.
- **`docs/data-model.md`:** the `JournalEntry` table and the `journalChecks` / `journalEntries` columns on `UserDailyActivity` (exact columns in task 060).
- **`docs/api.md`:** a new section "New endpoints — Writing Journal" with the contract below. Under AI rate limiting, add the `journal` bucket.
- **`docs/security.md`:**
  - the journal in the authorization table (owner only, otherwise **403**);
  - data minimization (entry text + languages + level only);
  - a first-visit **privacy notice**. English draft: "Your journal entries are checked by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address." The Korean goes to Dr. Kim for review.
- **`docs/design/ui-spec.md`:** add `/journal`, `/journal/history` and `/journal/:id` to "New screens".
- **`docs/README.md`:** add the new doc to the index.

### API contract

camelCase JSON, mounted at `/api/journal`, behind `requireAuth` and the origin check.

| Method + path | Body | 200 response | Errors |
|---|---|---|---|
| `GET /api/journal/today` | — | `{ date: 'YYYY-MM-DD', entry: JournalEntry \| null, checksRemaining: number }` | — |
| `PUT /api/journal/today` | `{ content: string }` (1–1000 chars, trimmed) | `{ entry }`: saves a draft, no AI call | 400 `VALIDATION_ERROR` |
| `POST /api/journal/today/check` | `{ content?: string }` (if given: save, then check) | `{ entry, checksRemaining, xpAwarded: number }` | 400 · 404 `NOT_FOUND` (no entry today) · 409 `PROFILE_INCOMPLETE` (no target language) · 429 `RATE_LIMITED` (`scope: 'user'` or `'service'`) · 503 `AI_UNAVAILABLE` |
| `GET /api/journal/entries?before=YYYY-MM-DD&limit=20` | — | `{ entries: JournalEntrySummary[], nextBefore: string \| null }` | 400 |
| `GET /api/journal/entries/:id` | — | `{ entry }` | 403 `FORBIDDEN` · 404 |
| `DELETE /api/journal/entries/:id` | — | 204 | 403 · 404 |

### Types

```ts
type JournalFeedbackItem = { type: 'grammar' | 'vocabulary' | 'spelling'; original: string; suggestion: string; note: string };

type JournalEntry = {
  id: number;
  entryDate: string;                     // the user's local date
  targetLanguage: 'English' | 'Korean';
  content: string;
  correctedText: string | null;          // null = no changes needed, or never checked
  feedback: JournalFeedbackItem[];       // ≤ 5
  overallComment: string | null;         // in the native language
  checkedAt: string | null;              // ISO-8601
  checkCount: number;
  feedbackStale: boolean;                // content edited since the last check
  editable: boolean;                     // entryDate is today
};

type JournalEntrySummary = {
  id: number;
  entryDate: string;
  preview: string;                       // ≤ 120 chars
  checked: boolean;
  correctionCount: number;
};
```

**Out of scope:** code.

## Acceptance criteria

1. The documents above are updated and linked from `docs/README.md`.
2. The contract, types and error codes follow `api.md` → Conventions (identity from the session, error body, zod 400 with `details`).
3. Open questions are marked `TODO(team)`, for example whether a deleted entry still counts toward the streak and XP (recommendation: yes, the activity happened).
4. The team reviews the doc PR before the backend tasks start.

## Refs

`docs/features/ai-tutor.md` · `docs/api.md` → Conventions, AI rate limiting · `docs/security.md` → AI and voice privacy · `docs/data-model.md`
