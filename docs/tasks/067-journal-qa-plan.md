# Plan: Task 067, Writing Journal QA: test plan and end-to-end pass (D6KELE-106)

**Status:** test plan approved by the ticket owner (2026-11-29). **Pass not run yet:** it is blocked until tasks 060–066 are merged (see "Readiness"). Every "Actual" cell says *Not run* until then.

**Sources:** [features/writing-journal.md](../features/writing-journal.md) and the `api.md` → "New endpoints — Writing Journal" contract (task 059, PR #75), plus task files [063](063-journal-streak-xp.md), [064](064-journal-page.md), [065](065-journal-history.md) and [066](066-journal-entry-points.md). If the spec and the shipped code disagree, the spec is expected and the difference is a bug (or a spec change the team accepts).

## Readiness (2026-12-03)

| Task | Jira | What QA needs from it | State |
|---|---|---|---|
| 059 spec | D6KELE-98 | The contract the cases are written against | PR #75 merged (2026-11-29) |
| 060 schema | D6KELE-99 | `JournalEntry`, `UserDailyActivity.journalChecks/journalEntries` | PR #90 open |
| 061 gateway | D6KELE-100 | `generateJournalFeedback` (privacy check, 503) | PR #91 open |
| 062 API | D6KELE-101 | `/api/journal/*`, 3-a-day limit | PR #92 open |
| 063 streak/XP | D6KELE-102 | XP once a day, streak and trend | PR #93 open |
| 064 page | D6KELE-103 | `/journal` | PR #66 merged (2026-12-01, frontend only) |
| 065 history | D6KELE-104 | `/journal/history`, `/journal/:id`, delete | PR #78 merged (2026-12-01, frontend only) |
| 066 entry points | D6KELE-105 | Quick link, recommendation, tutor link | PR #79 open |

The pass runs on `main` (or a local merge of the open journal branches if `main` isn't ready near the deploy) once all eight are in.

## Decisions (ticket owner, 2026-11-29)

- **R1:** two phases. Commit this plan now (draft PR), then run the pass after 060–066 merge and add the results to the same PR.
- **R2:** test 503 by temporarily setting an invalid `GEMINI_API_KEY` in the local `.env` (restore it afterwards; never committed).
- **R3:** check privacy with a temporary local `console.log` of the gateway input (never committed), and also point to task 061's gateway-input unit test.
- **R4:** seed history and back-dated entries with the SQL below, on the local Docker DB only. Use `default_time_zone` for the midnight case.
- **R5:** each failure gets a bug drafted here, approved by the ticket owner, then created in Jira, linked to D6KELE-96. Highest/High only for release blockers.
- **R6:** the Korean copy table below is sent to Dr. Kim by a team member (not by an agent). His reply is recorded in "Korean copy review".

## Setup

1. Local servers (`docs/development.md`): `docker compose up -d db`, import `database-import-all-in-one.sql`, `cd GG/Backend && npm run migrate && npm start` (:8080), `cd GG/Frontend && npm run dev` (:5173). A real Gemini key in `GG/Backend/.env` (free tier).
2. Env: defaults (`AI_DAILY_JOURNAL_CHECKS` unset = 3, `JOURNAL_DAILY_XP` unset = 10).
3. Test accounts, registered through the app (synthetic data only):

   | Account | native → target | Level | Time zone | Used for |
   |---|---|---|---|---|
   | **QA-EN** | Korean → English | Beginner | `America/New_York` | English target, most cases |
   | **QA-KO** | English → Korean | Beginner | `America/New_York` | Korean target |
   | **QA-NOLANG** | English → *(none)* | — | UTC | Missing target language |

   Each case starts from a fresh account or a reset account unless it says otherwise. To reset a QA account's journal (all its entries and journal counters; local DB only, never on production):

   ```sql
   SET @u = (SELECT id FROM useraccount WHERE email = '<qa email>');
   DELETE FROM JournalEntry WHERE userId = @u;
   UPDATE UserDailyActivity SET journalChecks = 0, journalEntries = 0 WHERE userId = @u;
   ```

4. Browser: Chrome, DevTools open (Network tab). UI language switched with the EN/KO toggle.

## Test cases

Status: **P** pass · **F** fail (bug linked) · **B** blocked · **—** not run.

### Writing and checking

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| J-01 | Privacy notice shows once | QA-EN, new browser profile. Open `/journal`. Click **I understand**. Reload. | The notice ("Your journal entries are checked by Google's Gemini AI…") shows on the first visit; after **I understand** it doesn't show again on reload. **Not now** closes it, but it shows again before the first check. Acknowledging the tutor notice doesn't hide this one | Not run | — | |
| J-02 | No target language → profile prompt | QA-NOLANG. Open `/journal`. Then call `POST /api/journal/today/check` with `{ "content": "hello" }` from the console | Page shows "Complete your profile" with **Edit profile** → `/edit-profile`. API: **409** `PROFILE_INCOMPLETE`. No Gemini call, `journalChecks` unchanged | Not run | — | |
| J-03 | Write, autosave, reload | QA-EN. Type 2–3 sentences. Wait ~1 s. Reload | "Saving…" → "Saved". `PUT /api/journal/today` in Network (no AI call). After reload the text is still there. Counter shows `n/1000` | Not run | — | |
| J-04 | Length limits | Paste 1001 characters; then clear the box to only spaces and try **Check my writing** | Input stops at 1000 (or the server returns 400 and the UI shows "Write between 1 and 1000 characters…"). Empty or whitespace-only text can't be checked. No row with empty content | Not run | — | |
| J-05 | Correct entry, EN target | QA-EN. Write a correct English entry, e.g. "Today I went to the library and read a book. It was quiet and relaxing." Check | Feedback: "Looks great, no corrections!", no correction items, an overall comment **in Korean** (native). `correctedText` null in the response. Checks left: 2 | Not run | — | |
| J-06 | Entry with mistakes, EN target | QA-EN, next day or cleared. "Yesterday I go to store and buyed two apple. It were delicious." Check | A corrected text, 1–5 items each with a type label + icon (Grammar/Vocabulary/Spelling, never color only), notes and the overall comment in **Korean**. The meaning is kept | Not run | — | |
| J-07 | Correct entry, KO target | QA-KO. "오늘은 친구와 같이 점심을 먹었어요. 정말 맛있었어요." Check | "Looks great, no corrections!" (or at most minor items), overall comment **in English** | Not run | — | |
| J-08 | Entry with mistakes, KO target | QA-KO. "어제 저는 학교에 가요. 친구가 많이 있었어요 그리고 재미있다." Check | Corrected Korean text, items with notes **in English**, comment in English | Not run | — | |
| J-09 | Edit after check → stale label | After J-06, change one word. Don't check | Old feedback stays, dimmed, with "You've edited since the last check. This feedback is for the earlier version." Check is enabled again. Reload: still stale (`feedbackStale: true`) | Not run | — | |
| J-10 | Check button while not stale | After a successful check, don't edit | Check is disabled (the page doesn't let you spend a check on unchanged text). Via the API, a re-check of unchanged text succeeds and **counts** | Not run | — | |

### Limits and errors

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| J-11 | Checks 1–3 allowed, 4th blocked (UI) | QA-EN, cleared day. Check, edit, check, edit, check, edit | "2 checks left today" → "1 check left today" → "No checks left today. Come back tomorrow!". The button is disabled after the 3rd | Not run | — | |
| J-12 | 4th check blocked (API) | Same user. `POST /api/journal/today/check` with new `content` | **429** `{ code: "RATE_LIMITED", scope: "user", retryAfterSeconds ≈ seconds to local midnight }` + `Retry-After`. The text is still saved (`content` updated). UI banner: "You've used all your checks for today. Your writing is saved…", no Retry | Not run | — | |
| J-13 | 503 handling | Set an invalid `GEMINI_API_KEY`, restart the backend. QA-EN, cleared day. Check. Restore the key, restart, check again | **503** `AI_UNAVAILABLE`. Banner: "The checker isn't available right now. Your writing is kept here…" with **Retry**. Text kept. `journalChecks` **still 0**, no XP. After restoring, the check succeeds and shows 2 left | Not run | — | |
| J-14 | Logged out → 401 | Log out. `GET /api/journal/today` | **401** `UNAUTHENTICATED`. `/journal` redirects to login | Not run | — | |

### Rewards and days

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| J-15 | XP once per day, streak counted | QA-EN, cleared day, no other activity today. Note XP and the dashboard. Check (1st), then check twice more | 1st check: response `xpAwarded: 10`, toast "+10 XP · streak kept!", `useraccount.xp` +10. 2nd and 3rd: `xpAwarded: 0`, no toast, XP unchanged. Dashboard: `practicedToday: true`, today's trend point +1 activity, streak includes today | Not run | — | |
| J-16 | Delete today's entry and rewrite → no second XP | After J-15, delete today's entry (history), write a new one, check | The check works (checks left = what was left today), `xpAwarded: 0`, XP unchanged. Streak and today's activity unchanged (J1/J2) | Not run | — | |
| J-17 | Midnight rollover | QA-EN with a checked entry today. Change `default_time_zone` to a zone where it's already tomorrow (e.g. `Pacific/Kiritimati`), reload `/journal` and `/journal/history` | `/journal` shows an empty editor for the new date with 3 checks. Yesterday's entry appears in history, opens read-only (`editable: false`), no edit/check. `POST /today/check` with no `content` → **404**. Restore the time zone afterwards | Not run | — | |

### History, delete, ownership

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| J-18 | History pagination > 20 | Seed 25 back-dated entries for QA-EN (SQL below). Open `/journal/history`, **Load more** until it goes away | Newest first. 20, then 5 more (25 + today's if any). No duplicates, no gaps (compare dates with the seed). Each row: local date, ≤ 120-char preview, "Checked · {n} corrections" / "Not checked". `nextBefore` null at the end | Not run | — | |
| J-19 | Read one entry | Open a checked past entry | Full read-only text + saved feedback (same layout as the page). Today's entry links back to `/journal` | Not run | — | |
| J-20 | Delete | Delete a past entry, confirm ("Delete this entry? This can't be undone."). Reload | Toast, back to the list, the entry is gone after reload. `DELETE` → 204. XP and streak unchanged | Not run | — | |
| J-21 | Another user's entry | Note an entry id of QA-EN. As QA-KO: open `/journal/<id>`; call `GET` and `DELETE /api/journal/entries/<id>` | UI "Entry not found" with a link to history. API **403** `FORBIDDEN` for both; the entry still exists. Sending `userId` in a body/query is ignored | Not run | — | |
| J-22 | Empty history | Fresh account. `/journal/history` | "No entries yet. Write your first one today." with a link to `/journal` | Not run | — | |

### Entry points

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| J-23 | Dashboard recommendation | QA-EN, cleared day. Open `/home`. Click **Write**. Check an entry, reload `/home` | "Write today's journal entry" card with **Write** → `/journal`. Gone on the next load after the first checked entry. Dismissable like the others. `?fixture=1` "All card types" shows it | Not run | — | |
| J-24 | Quick link and tutor link | `/home` quick links → **Journal**; `/tutor` → **Daily journal** | Both open `/journal` | Not run | — | |

### Accessibility and layout

| ID | Case | Steps | Expected | Actual | Status | Bug |
|---|---|---|---|---|---|---|
| J-25 | 360 px, English | DevTools 360×740, UI English. `/journal` (empty, checked, stale, error, out of checks), `/journal/history`, `/journal/:id`, delete dialog | No horizontal scroll, nothing clipped, buttons reachable, long words wrap | Not run | — | |
| J-26 | 360 px, Korean | Same as J-25 with the UI in Korean | Same; Korean wraps by word (`break-keep`), no overflow | Not run | — | |
| J-27 | Keyboard only | Tab through notice → editor → Check → feedback → history → entry → delete dialog | Every control reachable and visible focus ring. After a check, focus moves to the Feedback heading. Dialog traps focus, Esc closes it. Enter/Space activate buttons | Not run | — | |
| J-28 | Reduced motion | OS/DevTools "prefers-reduced-motion: reduce". Run a check, open dialogs | No press/lift or fade animations beyond what the app allows under reduced motion; spinner may stay. Nothing breaks | Not run | — | |
| J-29 | Screen reader labels (spot check) | NVDA or Chrome accessibility tree on `/journal` | Editor labelled "Today's entry", counter and checks left announced via `aria-describedby`, correction types read as text | Not run | — | |

## Data check (MySQL, after the pass)

```sql
-- 1. One entry per user per local day: must return no rows.
SELECT userId, entryDate, COUNT(*) AS n FROM JournalEntry GROUP BY userId, entryDate HAVING n > 1;

-- 2. journalChecks = successful checks. A failed (503/429) check adds nothing.
--    Compare with the notes from J-11, J-13, J-15 (checkCount on the entries of that day,
--    plus any entry deleted that day: note its checkCount before J-16 deletes it).
SELECT a.userId, a.activityDate, a.journalChecks, a.journalEntries,
       COALESCE(SUM(e.checkCount), 0) AS checksOnEntries
FROM UserDailyActivity a
LEFT JOIN JournalEntry e ON e.userId = a.userId AND e.entryDate = a.activityDate
WHERE a.userId IN (<qa ids>)
GROUP BY a.userId, a.activityDate, a.journalChecks, a.journalEntries;

-- 3. journalEntries is 0 or 1, and XP was given at most once per day.
SELECT userId, activityDate, journalEntries FROM UserDailyActivity WHERE journalEntries > 1;
SELECT userId, entryDate, xpAwarded FROM JournalEntry WHERE xpAwarded = 1 AND userId IN (<qa ids>);
```

Results:

| Check | Expected | Actual | Status |
|---|---|---|---|
| D-1 one row per user per day | 0 rows | Not run | — |
| D-2 `journalChecks` = successful checks | Equal for every QA day, failed checks not counted | Not run | — |
| D-3 `journalEntries` ≤ 1, one `xpAwarded` per day | 0 rows / ≤ 1 per day | Not run | — |
| D-4 API never returns `userId`, `checkedContent`, `tokenCount`, `model` | Absent in every journal response seen in Network | Not run | — |

## Privacy check (local run)

1. Temporarily add `console.log('[journal-gw-input]', JSON.stringify({ systemInstruction, contents }))` just before the Gemini request in `generateJournalFeedback` (`src/Service/llmGateway.js`). **Never commit it.**
2. As QA-EN (whose name and email are known), run one check.
3. Confirm the logged input holds only: the entry text (in the **user turn**, not in the system instruction), the target and native languages, and the level. No id, name, email, time zone or other profile field. Search the log line for the account's name and email: no match.
4. Remove the log line, `git diff` shows no change to `llmGateway.js`.
5. Also note the task 061 unit test that asserts the gateway input (file and test name) here.

| Check | Expected | Actual | Status |
|---|---|---|---|
| P-1 Gateway input | Text + languages + level only; text in the user turn | Not run | — |
| P-2 Unit test exists and passes | Task 061 test on the gateway input | Not run | — |

## Seed for history (local DB only, not committed as a script)

25 back-dated entries for QA-EN, alternating checked / not checked:

```sql
SET @u = (SELECT id FROM useraccount WHERE email = '<qa-en email>');
INSERT INTO JournalEntry (userId, entryDate, targetLanguage, content, checkedContent, correctedText,
                          feedback, overallComment, checkCount, checkedAt, xpAwarded, createdAt, updatedAt)
WITH RECURSIVE n AS (SELECT 1 AS i UNION ALL SELECT i + 1 FROM n WHERE i < 25)
SELECT @u, CURDATE() - INTERVAL i DAY, 'English',
       CONCAT('QA seed entry ', i, '. ', REPEAT('Some words for the preview. ', 6)),
       IF(i % 2 = 0, CONCAT('QA seed entry ', i, '. ', REPEAT('Some words for the preview. ', 6)), NULL),
       NULL,
       IF(i % 2 = 0, JSON_ARRAY(JSON_OBJECT('type','grammar','original','go','suggestion','went','note','시제')), NULL),
       IF(i % 2 = 0, '잘했어요!', NULL),
       IF(i % 2 = 0, 1, 0), IF(i % 2 = 0, NOW() - INTERVAL i DAY, NULL), 0, NOW(), NOW()
FROM n;
```

Checked on 2026-12-03 against task 060's migration in PR #90 (`35create-JournalEntry.cjs`): every column above exists with a matching type, `targetLanguage` takes `English` / `Korean`, and the columns left out (`id`, `tokenCount`, `model`) are auto-increment or nullable. If #90 changes before it merges, adjust the insert to the shipped model; the point is 25 dated rows.

## Korean copy review (AC3)

Every journal string, to be sent to Dr. Kim. From PR #66 (task 064), PR #78 (task 065) and PR #79 (task 066). Only the Korean column needs his review.

| Where | English | Korean |
|---|---|---|
| Privacy notice | Your journal entries are checked by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address. | 일기는 Google의 Gemini AI가 검사합니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요. |
| Notice title / buttons | Before you start · Not now · I understand | 시작하기 전에 · 나중에 · 이해했어요 |
| Page title | Today's journal | 오늘의 일기 |
| Language line | Writing in English / Korean | 영어로 쓰는 중 / 한국어로 쓰는 중 |
| Editor label / placeholder | Today's entry · Write a few sentences about your day… | 오늘의 일기 · 오늘 하루에 대해 몇 문장 써 보세요… |
| Save status | Saving… · Saved · Couldn't save. We'll try again when you keep writing. | 저장 중… · 저장됨 · 저장하지 못했어요. 계속 쓰면 다시 저장할게요. |
| Check button | Check my writing · Checking… | 내 글 검사하기 · 검사 중… |
| Checks left | {n} checks left today · No checks left today. Come back tomorrow! | 오늘 남은 검사 {n}회 · 오늘은 검사를 모두 사용했어요. 내일 다시 와 주세요! |
| Feedback headings | Feedback · Correction · Corrections ({n}) · Overall | 피드백 · 교정 · 교정 ({n}) · 총평 |
| Correction types | Grammar · Vocabulary · Spelling | 문법 · 어휘 · 맞춤법 |
| No corrections | Looks great, no corrections! | 아주 좋아요, 고칠 부분이 없어요! |
| Stale feedback | You've edited since the last check. This feedback is for the earlier version. | 마지막 검사 이후에 글을 수정했어요. 아래 피드백은 이전 글에 대한 거예요. |
| XP toast | +{n} XP · streak kept! | +{n} XP · 연속 기록 유지! |
| Profile prompt | Complete your profile · Choose the language you want to practice, so we know which language to check your journal in. · Edit profile | 프로필을 완성해 주세요 · 연습하고 싶은 언어를 선택하면 그 언어로 일기를 검사해 드려요. · 프로필 수정 |
| Load error | We couldn't load your journal. · Retry · Loading… | 일기를 불러오지 못했어요. · 다시 시도 · 불러오는 중… |
| Own limit (429 user) | You've used all your checks for today. Your writing is saved, so you can check it again in {time}. | 오늘 검사 횟수를 모두 사용했어요. 작성한 글은 저장되어 있으니 {time} 후에 다시 검사해 주세요. |
| Service busy (429 service) | The checker is busy right now, try again in {time}. Your writing is kept here. | 검사 기능이 지금 많이 바빠요. {time} 후에 다시 시도해 주세요. 작성한 글은 그대로 있어요. |
| Unavailable (503) | The checker isn't available right now. Your writing is kept here, so you can try again. | 검사 기능을 지금은 사용할 수 없어요. 작성한 글은 그대로 있으니 다시 시도해 주세요. |
| Length (400) | Write between 1 and 1000 characters, then check again. | 1자에서 1000자 사이로 작성한 뒤 다시 검사해 주세요. |
| Other error | Something went wrong. Your writing is kept here, so you can try again. | 문제가 생겼어요. 작성한 글은 그대로 있으니 다시 시도해 주세요. |
| Dashboard (task 066) | Journal · Write today's journal entry · Write | 일기 · 오늘의 일기를 써 보세요 · 쓰기 |
| AI Tutor link (task 066) | Daily journal | 오늘의 일기 |
| History title / links (task 065) | Past entries · Today's journal · Write today's entry | 지난 일기 · 오늘의 일기 · 오늘의 일기 쓰기 |
| History list (task 065) | No entries yet. Write your first one today. · Checked · 1 correction · Checked · {n} corrections · Not checked · Load more | 아직 일기가 없어요. 오늘 첫 일기를 써 보세요. · 검사 완료 · 교정 1개 · 검사 완료 · 교정 {n}개 · 검사 안 함 · 더 보기 |
| History errors (task 065) | We couldn't load your entries. · Couldn't load more entries. | 일기 목록을 불러오지 못했어요. · 일기를 더 불러오지 못했어요. |
| Entry view (task 065) | Your entry · Edit today's entry · Not checked yet. This entry has no feedback. · We couldn't load this entry. | 내 일기 · 오늘의 일기 수정 · 아직 검사하지 않았어요. 이 일기에는 피드백이 없어요. · 일기를 불러오지 못했어요. |
| Entry not found (task 065) | Entry not found · It may have been deleted, or the link is wrong. · Go to past entries | 일기를 찾을 수 없어요 · 삭제되었거나 잘못된 링크일 수 있어요. · 지난 일기 보기 |
| Delete (task 065) | Delete · Delete this entry? This can't be undone. · The text and its feedback are deleted for good. · Cancel · Entry deleted. · Couldn't delete that entry. Please try again. | 삭제 · 이 일기를 삭제할까요? 되돌릴 수 없어요. · 글과 피드백이 완전히 삭제돼요. · 취소 · 일기를 삭제했어요. · 일기를 삭제하지 못했어요. 다시 시도해 주세요. |

| Sent | By | Response | Changes made |
|---|---|---|---|
| By 2026-12-03 (the whole table above, task 064–066 strings) | The team, directly with Dr. Kim | **Approved**, no changes (recorded 2026-12-03, together with the conversation starters, D6KELE-116) | None |

## Results summary

*Filled in after the pass.*

| Area | Cases | Pass | Fail | Blocked | Not run |
|---|---|---|---|---|---|
| Writing and checking | J-01–J-10 | | | | 10 |
| Limits and errors | J-11–J-14 | | | | 4 |
| Rewards and days | J-15–J-17 | | | | 3 |
| History, delete, ownership | J-18–J-22 | | | | 5 |
| Entry points | J-23–J-24 | | | | 2 |
| Accessibility and layout | J-25–J-29 | | | | 5 |
| Data / privacy | D-1–D-4, P-1–P-2 | | | | 6 |

### Bugs filed (linked to D6KELE-96)

| Jira | Case | Summary | Priority | State |
|---|---|---|---|---|
| — | | | | |

### Release call (AC2)

Open Highest/High bugs at the end of the sprint: *TBD*. Accepted by the team: *TBD*.
