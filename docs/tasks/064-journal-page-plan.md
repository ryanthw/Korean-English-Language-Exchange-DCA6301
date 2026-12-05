# Plan: Task 064, Journal page: write today's entry, check it, show feedback (D6KELE-103)

**Status:** approved by the ticket owner (2026-11-24) and implemented against the task 059 contract with a mocked API; see "Results" below. **Integration with the real API waits for task 062** (D6KELE-101), which is not built yet.

## Context

- Task 059 (the spec doc) and task 062 (the API) are both still To Do, so `docs/api.md` doesn't have the journal section yet. The client types are copied from the contract in the task 059 ticket (D6KELE-98). If the reviewed spec changes them, `src/api/journalApi.ts` is the one place to update.
- The task file allows starting against a mocked API and integrating after task 062.

## Files

| File | What |
|---|---|
| `src/api/journalApi.ts` (new) | `JournalEntry`, `JournalFeedbackItem`, `JournalEntrySummary` types (as in the contract), `MAX_JOURNAL_CHARS`, and `getJournalToday` / `saveJournalToday` / `checkJournalToday` over the shared `http` |
| `src/app/components/journal/journalErrors.ts` (new) | `classifyJournalError` (409 `PROFILE_INCOMPLETE`, 429 user/service, 503, 400, 404) and `journalErrorCopy` (friendly bilingual copy; the user limit has no Retry). Reuses `readTutorError` and `formatRetryTime` |
| `src/app/components/journal/journalPrivacy.ts` (new) | Journal notice text and acknowledgement under its own key `lm_journal_notice_ack_v1:{userId}` (same mechanism as the tutor's) |
| `src/app/components/journal/JournalEditor.tsx` (new) | Textarea, `n/1000` counter, `aria-live` "Saving…/Saved", Check button and "{n} checks left today" |
| `src/app/components/journal/JournalFeedback.tsx` (new) | Correction (`PencilLine` + "Correction"), items (type label, `original → suggestion`, note), overall comment, "Looks great", stale note + dimming. Task 065 can reuse it as is |
| `src/app/components/journal/JournalPage.tsx` (new) | Route component: header, skeleton, load error + Retry, profile card, autosave, check flow, XP toast, privacy notice, focus to the feedback |
| `src/app/routes.tsx` | `{ path: 'journal', Component: JournalPage }` under `Layout` |
| `src/app/components/tutor/PrivacyNoticeDialog.tsx` | Optional `notice` prop (defaults to the tutor's wording, so the tutor is unchanged) |

## Behavior decisions (small, reversible)

- **Autosave:** about 800 ms after the last keystroke and on blur, with one request in flight at a time (a change made during a save queues one more). Empty text isn't saved, because the API rejects it. A pending save is flushed when leaving the page.
- **Check** sends the current text (`POST /today/check { content }`), so the server saves and then checks in one call, with no separate `PUT`. A save that was already in flight can't overwrite the checked entry (generation counter).
- **Stale:** uses the server's `feedbackStale` on load, then compares against the text that was checked, so the note appears while typing without waiting for the autosave.
- **Privacy notice:** opens on the first visit, and again on Check until it is accepted, so no text reaches the AI before the learner has seen it. "Not now" closes it without recording anything.
- **Target language:** taken from the entry, or from the profile (`/api/v1/getUserProfile/:id`) before there is an entry. The profile card shows when the profile has no target language, or when a check returns 409.
- **Screen readers:** after a check, focus moves to the "Feedback" heading. The DOM order is correction → items → overall comment, and the arrow is read as "becomes".
- **Theme tokens only** (`bg-card`, `text-muted-foreground`, `accent-*`), with no raw palette colors.

## Korean copy for Dr. Kim

| English | 한국어 |
|---|---|
| Today's journal | 오늘의 일기 |
| Writing in English / Korean | 영어로 쓰는 중 / 한국어로 쓰는 중 |
| Write a few sentences about your day… | 오늘 하루에 대해 몇 문장 써 보세요… |
| Saving… / Saved | 저장 중… / 저장됨 |
| Couldn't save. We'll try again when you keep writing. | 저장하지 못했어요. 계속 쓰면 다시 저장할게요. |
| Check my writing / Checking… | 내 글 검사하기 / 검사 중… |
| {n} checks left today | 오늘 남은 검사 {n}회 |
| No checks left today. Come back tomorrow! | 오늘은 검사를 모두 사용했어요. 내일 다시 와 주세요! |
| Feedback / Correction / Overall | 피드백 / 교정 / 총평 |
| Grammar / Vocabulary / Spelling | 문법 / 어휘 / 맞춤법 |
| Looks great, no corrections! | 아주 좋아요, 고칠 부분이 없어요! |
| You've edited since the last check. This feedback is for the earlier version. | 마지막 검사 이후에 글을 수정했어요. 아래 피드백은 이전 글에 대한 거예요. |
| +{xp} XP · streak kept! | +{xp} XP · 연속 기록 유지! |
| Complete your profile / Edit profile | 프로필을 완성해 주세요 / 프로필 수정 |
| Choose the language you want to practice, so we know which language to check your journal in. | 연습하고 싶은 언어를 선택하면 그 언어로 일기를 검사해 드려요. |
| We couldn't load your journal. / Retry | 일기를 불러오지 못했어요. / 다시 시도 |
| You've used all your checks for today. Your writing is saved, so you can check it again in {time}. | 오늘 검사 횟수를 모두 사용했어요. 작성한 글은 저장되어 있으니 {time} 후에 다시 검사해 주세요. |
| The checker is busy right now, try again in {time}. Your writing is kept here. | 검사 기능이 지금 많이 바빠요. {time} 후에 다시 시도해 주세요. 작성한 글은 그대로 있어요. |
| The checker isn't available right now. Your writing is kept here, so you can try again. | 검사 기능을 지금은 사용할 수 없어요. 작성한 글은 그대로 있으니 다시 시도해 주세요. |
| Write between 1 and 1000 characters, then check again. | 1자에서 1000자 사이로 작성한 뒤 다시 검사해 주세요. |
| Something went wrong. Your writing is kept here, so you can try again. | 문제가 생겼어요. 작성한 글은 그대로 있으니 다시 시도해 주세요. |
| **Privacy notice:** Your journal entries are checked by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address. | 일기는 Google의 Gemini AI가 검사합니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요. |

## Results (2026-11-24)

**Checks:**

- `npm run lint`: pass.
- `npm run verify`: the build passes. `tsc` reports 63 errors, the same 63 (file, line, code) as a clean `origin/main`, all in untouched files (`teamsApi`, `AgoraCall`, `Schedule`…). There are no new type errors and none in the files above.

**Browser:** Chrome, against a throwaway fake of the task 059 contract (not committed: auth/me, profile and the 3 journal endpoints, a 3-check limit, switchable 429 user/service, 503 and 500):

| Case | Result |
|---|---|
| First visit: privacy notice with the journal wording; "Not now" doesn't record; Check reopens it; "I understand" continues the check | ✅ |
| Typing → one `PUT` after the pause (not one per key), "Saved", counter `29/1000` | ✅ |
| Check → "Checking…" → feedback, "+15 XP · streak kept!", "2 checks left today"; the check is a single `POST` with the text | ✅ |
| Correction with icon + "Correction" label; items with type label, original → suggestion, note; overall comment | ✅ |
| Focus moves to "Feedback"; reading order correction → items → overall; icons `aria-hidden`; arrow read as "becomes" | ✅ |
| Edit after check → stale note, old feedback dimmed; autosaves | ✅ |
| Reload → text, stale state and checks left survive; notice not shown again | ✅ |
| Error-free text → "Looks great, no corrections!"; no second XP toast | ✅ |
| 3rd check → button disabled, "No checks left today"; exactly 3 check requests reached the server | ✅ |
| Server 429 user → friendly limit message with time to midnight, no Retry, text kept | ✅ |
| 429 service / 503 / 500 → friendly copy + Retry, text kept, checks not used up, no stack trace shown; Retry succeeds and clears the banner | ✅ |
| Profile without a target language → "Complete your profile" card linking to `/edit-profile` | ✅ |
| API down on load → "We couldn't load your journal" + Retry → loads after the API is back | ✅ |
| Korean and English at 360 px (same-origin iframe): no horizontal scroll, button full width, long banner wraps | ✅ |

**Not checked:**

- **End to end against the real API (AC1):** blocked on task 062. Re-run the table above against it once it lands.
- **Reduced motion with the OS setting on:** the setting couldn't be switched from the test browser. The page only animates through `FadeIn` (`useMotionSafe`, so it is instant when the setting is on), `ui/skeleton` (`motion-reduce:animate-none`) and `PRESS_CLASS`. The only exception is the button's `Loader2` spinner, the same one the tutor uses.
- The loading skeleton was only seen in passing, because the fake API answers too fast.
