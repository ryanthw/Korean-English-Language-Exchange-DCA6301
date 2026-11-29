# Task 064: Journal page: write today's entry, check it, show feedback (D6KELE-103)

**Jira:** [D6KELE-103](https://dca-6301.atlassian.net/browse/D6KELE-103) (Task, 5 pts) · **Epic:** [D6KELE-96](https://dca-6301.atlassian.net/browse/D6KELE-96) Writing Journal · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 059 (contract). It can start against a mocked API and integrates after task 062.

## Goal

At `/journal` the learner writes today's entry in their target language, checks it, and reads the corrections.

## Files

- `src/api/journalApi.ts`: a typed client over the shared `http`, with the types exactly as in the task 059 spec:

  ```ts
  getJournalToday(): Promise<{ date: string; entry: JournalEntry | null; checksRemaining: number }>
  saveJournalToday(content: string): Promise<{ entry: JournalEntry }>
  checkJournalToday(content?: string): Promise<{ entry: JournalEntry; checksRemaining: number; xpAwarded: number }>
  ```

- `src/app/components/journal/`:
  - `JournalPage.tsx` (the route component);
  - `JournalEditor.tsx`;
  - `JournalFeedback.tsx` (task 065 reuses it);
  - `journalErrors.ts`, which maps 409 `PROFILE_INCOMPLETE`, 429 user/service and 503 to friendly copy. Reuse the tutor's wording where it fits.
- `routes.tsx`: `{ path: 'journal', Component: JournalPage }` under `Layout`. Entry points are task 066.

## Behavior

- **Header:** "Today's journal", the local date, and "Writing in {target language}".
- **No target language** in the profile: show a "Complete your profile" card linking to `/edit-profile`, as `TutorHome` does.
- **Editor:**
  - a textarea with a live `n/1000` counter;
  - autosave the draft with `PUT /today`, debounced about 800 ms and on blur;
  - show "Saved" / "Saving…" in an `aria-live` region.
- **Check button** ("Check my writing"): calls `POST /today/check` with the current text. It is disabled when the text is empty, a check is running, or `checksRemaining === 0`. Below it: "{n} checks left today".
- **Feedback panel:**
  - the corrected text with a `PencilLine` icon and the label "Correction" (never color alone);
  - each item with its type label (Grammar/Vocabulary/Spelling), `original → suggestion`, and the note;
  - the overall comment;
  - "Looks great, no corrections!" when `correctedText` is null and there's no feedback.
- **Stale feedback:** when the text was edited after the check (`feedbackStale`), show "You've edited since the last check" and keep the old feedback dimmed.
- **XP:** when `xpAwarded > 0`, toast "+{xp} XP · streak kept!".
- **Privacy notice:** the journal wording from task 059, shown once per user (same mechanism as the tutor's, separate key).
- **Loading and errors:**
  - a skeleton while today's entry loads (`ui/skeleton`);
  - on a load error, a banner with Retry;
  - on a check error, a banner that keeps the text.
- **Motion:** use the `components/motion/` helpers (task 052), so everything respects reduced motion.

**Out of scope:** history and entry points (tasks 065, 066), and voice input.

## Acceptance criteria

1. Write → autosave → check → feedback works end to end against the API, and the entry survives a reload.
2. The fourth check of the day is blocked in the UI. A 429 from the server shows the friendly limit message, not an error dump.
3. Corrections show an icon and a text label, not just color, and screen readers read the feedback in order.
4. Every string uses `t()`. The Korean copy is listed in the PR for Dr. Kim.
5. `cd GG/Frontend && npm run lint && npm run verify` pass (no new type errors). Checked in the browser in English and Korean at 360 px wide with no horizontal scroll, and with reduced motion on. Uses `components/ui/*` and theme tokens only.

## Refs

Reuse: `components/tutor/TutorMessageBubble.tsx` (correction + feedback list), `components/tutor/PrivacyNoticeDialog.tsx` + `privacyNotice.ts`, `components/tutor/TutorErrorBanner.tsx` + `tutorErrors.ts`, `components/motion/*` · `docs/design/ui-spec.md`
