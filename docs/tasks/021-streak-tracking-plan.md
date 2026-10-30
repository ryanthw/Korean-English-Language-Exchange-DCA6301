# Task 021 plan — Streak tracking and chat/call activity (backend)

Status: **agent-proposed; approved by the ticket owner, Daniel Lim, 2026-10-30 (D1–D4 as recommended, option (a)).**

Task: [021-streak-tracking.md](021-streak-tracking.md) · Jira D6KELE-21

## What the code does today (findings)

1. **The stub is waiting.** `dashboardService.js:66` has `streak: null, // D6KELE-21 → streakService.getStreak`, so `getSummary` returns `{ days: 0, practicedToday: false }` for everyone. Two consumers are already on `main`: `StreakCard` (D6KELE-11) and recommendation rule 2, "streak ≥ 2 and not practiced today" (`recommendationService.js:51`). Both start working as soon as the loader is wired.
2. **No chat or call writer exists.** `recordActivity` is called only for XP and games (games, quests, challenges). `chatMessages` and `callsCompleted` are always 0, so `socialStatsService`'s `callsAndMeetingsThisWeek` (`SUM(callsCompleted)`) and the trend chart's activity count (`progressService.js:61-62`) miss chat and calls too.
3. **`recordActivity` is already non-fatal** without a transaction: it catches, logs and returns `false` (`dailyActivityService.js`). Calling it *after* the message/invite is saved, without a transaction, gives AC4 for free.
4. **Chat:** one creation path, `messageService.handleMessageModel` (`MessageModel.create`), used by `POST /api/v1/messages` and legacy `POST /Message`. Both are `self('body.senderId')`-guarded (task 001b), so `senderId` is the session user.
5. **Calls: two paths, only one has a "connected" event.**
   - **Direct calls** (Chat → call button): caller `POST /api/v1/call-invite`, callee `POST /call-invite/:id/accept` (`IncomingCallNotifier`), both open `/call/<channel>`. Accept is the server's connect signal.
   - **Scheduled meetings** (Schedule → Join → `/call/:meetingId`): no invite. The backend only sees each user's own `POST /api/v1/agora/token` (body `{ channelName: "meeting-<id>", uid }`), sent on page load even if the partner never joins and again on every refresh. Nothing tells the server that both people were in the call.
6. **No call-end event.** Leaving is client-only (`client.leave()` in `AgoraCall.tsx`), so `callMinutes` can't be recorded reliably (ticket: leave it 0 and say so).
7. **`messageController.addMessage` has no try/catch** (Express 4 doesn't catch async errors), so a failed `MessageModel.create` already ends the process. Pre-existing, separate from the writer (which can't throw). Reported, not fixed (task 001b found the same pattern in `/createFriends`).
8. **Practice day** per the ticket counts `gamesCompleted`, `tutorSessions`, `callsCompleted`, `chatMessages`, `tutorMessages`. An XP-only row (e.g. a challenge bonus) isn't a practice day by itself; the game that earned it already counts.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Scheduled-meeting calls (finding 5) | (a) Count only direct calls (invite accepted) in this task. Meetings get a follow-up ticket for a real "connected" signal (e.g. the client reports when the partner's stream appears; that's a new endpoint, so it needs a contract change). (b) Count a meeting when a participant requests an Agora token for `meeting-<id>` | **(a)**: the spec defines `callsCompleted` as "a call that actually connected". A token request isn't one: it fires when only one person shows up, and again on every refresh, which would inflate "calls this week" and the trend chart. The cost of (a): a day whose only practice was a scheduled call doesn't count toward the streak until the follow-up lands |
| D2 | Streak window (the ticket suggests one ranged read of ~366 days) | (a) Read the last 366 local days; a streak can show at most 366. (b) Read all of the user's practice dates | **(a)**: one bounded query per request (the ≤ 2 s budget). `UserDailyActivity` only has data since the task 003 backfill, so nobody is near a year. The cap is documented in the code |
| D3 | Where the chat writer goes | (a) In `messageService.handleMessageModel`, right after `MessageModel.create` (the ticket's location). (b) In `messageController.addMessage` | **(a)**: the one place a message row is created, so every route that posts a message counts |
| D4 | Rows on a "practice day" | `gamesCompleted + tutorSessions + callsCompleted + chatMessages + tutorMessages > 0` as the ticket says (finding 8) | **As written.** One exported `isPracticeDay(row)` used by the query filter and the tests |

Small details (my call, listed for the report): `getStreak` filters in SQL (`WHERE … AND (gamesCompleted + … ) > 0`), so it reads only practice dates; `computeStreak(dates, today)` takes `YYYY-MM-DD` strings in any order and counts a date after `today` (a row written before the user moved to a zone that is behind) as today, the same as the trend chart; the call writer runs after `invite.save()` succeeds and records for `invite.callerId` and `invite.calleeId` (two `recordActivity` calls, each in its user's own zone).

## Files

| File | Change |
|---|---|
| `GG/Backend/src/Service/streakService.js` | **New.** `STREAK_WINDOW_DAYS = 366`, `isPracticeDay(row)`, `computeStreak(dates, today)` (pure), `getStreak(userId, { at })`: zone lookup + one ranged `UserDailyActivity` read |
| `GG/Backend/src/Service/dashboardService.js` | `SECTION_LOADERS.streak = (userId, { at }) => getStreak(userId, { at })` |
| `GG/Backend/src/Service/messageService.js` | After `MessageModel.create`: `await recordActivity(senderId, { chatMessages: 1 })` |
| `GG/Backend/src/route/callInviteRoutes.js` | After a successful accept: `recordActivity` `{ callsCompleted: 1 }` for caller and callee |
| `GG/Backend/test/streakService.test.js` | **New.** Unit: `computeStreak`, `isPracticeDay`, time zones |
| `GG/Backend/test/streakService.db.test.js` | **New.** DB: `getStreak` for seeded users, other users' rows ignored, XP-only days ignored |
| `GG/Backend/test/streakWriters.http.test.js` | **New.** HTTP + DB: posting a message increments `chatMessages`; accepting a call increments both users' `callsCompleted`; a declined/cancelled invite doesn't; a failing writer doesn't fail either request |
| `GG/Backend/test/dashboardService.test.js` | The `streak` loader is wired (not the stub) |
| `GG/Backend/test/dashboardSummary.http.test.js` | Add: the summary's `streak` comes from `getStreak`, and the "keep your streak" card appears/disappears with it |
| `docs/features/home-dashboard.md` | Note D1 (direct calls only until the follow-up) under Rules → `UserDailyActivity` writers |

No migrations, no new endpoints, no frontend changes.

## Steps (each leaves the app runnable, tests in the same commit)

1. `streakService.js` + unit and DB tests.
2. Wire the loader in `dashboardService.js` + test.
3. Chat writer + DB test.
4. Call writer + DB/HTTP test.
5. Docs (`home-dashboard.md` note, plan status), verification, PR.

## Tests and verification

| Test | Covers |
|---|---|
| `computeStreak`: 3 days ending today → `{3, true}`; ending yesterday → `{3, false}`; last 2 days ago → `{0, false}`; gap in the middle stops the count; duplicates ignored, a future date counts as today; empty → `{0, false}` | AC1 |
| Time zones: fixed `at` just after UTC midnight (`2026-10-27T00:30Z`) with activity on the user's local "today": `America/New_York` (still 10-26 locally) and `Asia/Seoul` (10-27 since 15:00 UTC) both keep the streak; the same `at` in UTC sees a different day | AC2 |
| `getStreak` (DB): seeded rows in New York → expected `{days, practicedToday}`; another user's rows don't count; an XP-only row isn't a practice day; a user with no rows → `{0, false}` | AC1, AC2 |
| Chat writer (HTTP + DB): two messages from A (Seoul) → A's local-day `chatMessages` = 2, the receiver gets nothing; a message refused with 403 records nothing | AC3 |
| Call writer (HTTP, `createApp()` + seeded sessions): accept → caller and callee each `callsCompleted` + 1; decline/cancel → no change | AC3 |
| AC4: `recordActivity` returns `false` instead of throwing on a DB error (existing `dailyActivityService` tests), and both writers run after the row is saved with no transaction, so the response doesn't depend on them. A test makes the writer's profile lookup fail and checks the message and the accept still return 200 (see Implementation notes) | AC4 |

Then `npm run verify` (with `DB_HOST` set, against the local bootstrapped DB) and `npm run lint` (no new warnings).

## Implementation notes (2026-10-30)

- **AC4 test:** a sender with no account can't be used to break the writer (the message insert fails its own FK first). Instead the test mocks `db.UserProfile.findByPk` (the writer's first step; neither route reads `UserProfile`) to throw, and checks the message and the accept still return 200 and save their rows, with no `UserDailyActivity` row and the "Failed to record daily activity" log.
- **`VideoCallInvite` has no migration** (development.md → Known issues), so CI's database doesn't have it; task 001b dropped its call-invite DB cases for that reason. `streakWriters.http.test.js` creates the table with the model's `sync()` only if it's missing, and drops it afterwards. Checked on a fresh database built like CI's (bundled import + `npm run migrate`, no `VideoCallInvite`): the call tests ran and the table was gone afterwards.
- **`computeStreak`** counts a date after `today` as today (finding: matches `progressService.buildTrendPoints`), instead of ignoring it.
- **`home-dashboard.md`** Rules: the streak definition now names the practice counters (it said "any activity"), plus the D1 note on calls.

## Risks

- **D1 gap:** scheduled-meeting calls don't count until the follow-up. Social stats' "calls this week" also stays low for users who only use scheduled calls. Worth a ticket now.
- **Double accept:** accept already returns 400 unless the invite is `ringing`, so a second accept can't double count.
- **Chat volume:** every message is one extra upsert (two indexed queries). Fine at our scale; the same pattern as game submits.
