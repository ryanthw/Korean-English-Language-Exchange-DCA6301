# Task 004 — Implementation Plan: Dashboard "Up next" meetings (backend)

| | |
|---|---|
| Task | Jira **D6KELE-23**, "Retrieve upcoming conversations (backend)". Part of Iteration Plan Feature 3, US1 (Dashboard). No `docs/tasks/004-*.md` task file exists. This plan uses the Jira ticket and the specs below as its scope |
| Owner | Brock Stoller |
| Proposed by | Claude Code (Opus 5.5), 2026-10-19. Revised 2026-10-23 |
| Inputs read | AGENTS.md; docs/README.md, api.md, security.md, data-model.md, development.md ("Writing tests"), design/user-flows.md, features/home-dashboard.md; tasks/001-session-auth.md + plan; `origin/task/003-progress-tracking` (D6KELE-22) plan and `localDate.js`; the repository (below) |
| Branch | `task/004-dashboard-upcoming` |
| Status | **Decisions made by the ticket owner (§8). Q2/Q4 flagged to Davis (D6KELE-19). Not implemented.** |

**Renumbered from 003 (2026-10-23).** Task 003 is Ryan's D6KELE-22 (progress tracking, `docs/tasks/003-progress-tracking.md`). This plan was drafted as "003" before that, but was never committed or pushed.

## 1. What I found in the repository

| Finding | Evidence |
|---|---|
| Meetings are **weekly recurring slots**, not dates: `day_of_week` (`'Monday'`…), `start_time`/`end_time` (`TIME`). No date, no time zone. "Upcoming" means computing each slot's next occurrence. | `src/models/MeetingModel.js`; `database/schema.mysql.sql` `MeetingModel` |
| `user1_id` is always the user who created the meeting. `user2_id` is the partner. | `Frontend/src/app/components/Schedule.tsx:337–356` |
| The Schedule page shows the stored wall-clock time to **both** participants with no time-zone conversion. | `Schedule.tsx:131–132` (`normalizeMeetingDayName`, `normalizeMeetingTimeLabel`) |
| `UserProfile.default_time_zone` exists (default `'UTC'`). The values are not validated as IANA names. | `src/models/UserProfile.js:36` |
| Both participant columns are indexed (`meeting_slot_unique` leads with `user1_id`; `MeetingModel_user2`). An `OR` lookup per user is cheap. | `database/schema.mysql.sql:125–126` |
| Some deployed DBs lack `topic`/`zoom_link`; `meetingController` falls back to raw SQL on `Unknown column`. | `src/controller/meetingController.js:16–30` |
| **`GET /api/dashboard/summary` belongs to Davis's D6KELE-19.** D6KELE-22 provides services that "Davis's summary endpoint calls and places under `learning` and `trends`". This ticket follows the same pattern for `upcoming.meetings`. | `docs/tasks/003-progress-tracking-plan.md` (on `origin/task/003-progress-tracking`) |
| D6KELE-22 adds `src/Service/localDate.js` with `normalizeTimeZone(tz)` (valid IANA name or `'UTC'`). This ticket reuses it instead of writing its own zone validation. | `localDate.js` on `origin/task/003-progress-tracking` (step 1, `645b0f5`) |
| Task 001a (sessions, `requireAuth` → `req.user = { id }`, `createApp({ sessionStore })`) is reviewed and waiting to merge. This ticket adds no route, so it doesn't depend on 001a. The summary endpoint does. | PR from `task/001a-sessions` |
| No date/time-zone library is installed. Node 22's `Intl` covers IANA zones and DST. | `package.json`; `.node-version` = 22 |

## 2. Design

### 2.1 Scope

This ticket delivers the **data for `upcoming.meetings`** of `GET /api/dashboard/summary` (api.md), the "Up next" meetings in DDD Table 5, as a service function. The route, controller and the other summary keys belong to D6KELE-19. `upcoming.pending` is out of scope (Q3).

### 2.2 Service contract

```js
// src/Service/upcomingMeetingsService.js
getUpcomingMeetings(userId, { now = new Date(), limit = 5 } = {})
  → Promise<Array<UpcomingMeeting>>
```

- `userId` is the session user. The caller (D6KELE-19's controller) passes `req.user.id` and nothing from the request. The service never takes a user id from anywhere else.
- Only meetings where `userId` is `user1_id` or `user2_id` are returned.
- D6KELE-19 places the result as `{ upcoming: { meetings } }`.

### 2.3 Item shape

```json
{ "id": 12,
  "partner": { "id": 31, "firstName": "Minji", "photo": "/uploads/…" },
  "topic": "Language exchange",
  "startsAt": "2026-10-21T19:00:00-04:00",
  "endsAt":   "2026-10-21T20:00:00-04:00",
  "inProgress": false,
  "joinUrl": "https://zoom.us/j/…" }
```

- `startsAt`/`endsAt`: ISO-8601 **with the viewer's offset** (api.md "Times"), from the viewer's `UserProfile.default_time_zone`, UTC if unset or invalid (`normalizeTimeZone`).
- `partner`: **only** `id, firstName, photo` (api.md rule; Q4). `photo` = `useraccount.profileImage`. No email or other profile fields.
- `topic`, `endsAt`, `inProgress`, `joinUrl` (Q2) support the "Join" button within 10 minutes of the start (user-flows.md step 6). `topic`/`joinUrl` are `null` when the column is missing or empty.
- Sorted soonest first, at most `limit` (default **5**; the spec gives no number).
- A meeting in progress (started, not ended) is included with `inProgress: true`.
- No meetings, or no `UserProfile` row → `[]` / UTC, never an error (empty state, IP US1 AC8).

### 2.4 Next-occurrence algorithm

Pure function `getNextOccurrence({ dayOfWeek, startTime, endTime }, now, timeZone)` in a new `src/Service/meetingSchedule.js`. It returns `{ start: Date, end: Date, inProgress }` or `null`:

1. Parse the day (`Monday`/`mon`/`MONDAY`) and `HH:MM[:SS]` times. Unparseable rows → `null` (skipped, not a 500).
2. Read "now" as wall-clock fields in the slot's zone (`Intl.DateTimeFormat#formatToParts`).
3. Take this week's occurrence unless it has already **ended**, else next week's. A slot with `end_time ≤ start_time` runs past midnight. Last week's occurrence is checked too, so a slot that started yesterday and is still running counts as in progress.
4. Convert local wall-clock → instant using the zone's UTC offset, re-checked once so occurrences across a DST change get the right offset.

Plus `formatInZone(date, timeZone)` → `'YYYY-MM-DDTHH:MM:SS±HH:MM'`.

**Slot zone (Q5, decided):** a stored slot is in the **creator's** (`user1_id`) zone. The instant is then rendered in the **viewer's** zone. Both participants get the same real instant.

### 2.5 Layering and queries

Split per development.md "Write code so it can be tested":

- `meetingSchedule.js`: pure date/time-zone math (no DB).
- `upcomingMeetingsService.js`:
  - `fetchUpcomingRows(userId)`: DB layer, **3 queries regardless of meeting count** (no N+1, home-dashboard.md): (1) the viewer's `UserProfile.default_time_zone`; (2) the viewer's meetings (`user1_id = ? OR user2_id = ?`, with the same `Unknown column` fallback as `meetingController`); (3) all partners' `useraccount` (`id, firstName, profileImage`) with their `UserProfile.default_time_zone` (the creator's zone, Q5), in one `IN (…)` query. Query 3 is skipped when there are no meetings.
  - `shapeUpcomingMeetings({ viewerId, viewerZone, meetings, users }, { now, limit })`: pure. It picks the partner, computes occurrences, sorts, caps and formats.
  - `getUpcomingMeetings(userId, opts)`: fetch + shape.

## 3. Files

| File | Change |
|---|---|
| `GG/Backend/src/Service/meetingSchedule.js` | **New.** Parsing, next occurrence, ISO-with-offset formatting. Imports `normalizeTimeZone` from `localDate.js` |
| `GG/Backend/src/Service/upcomingMeetingsService.js` | **New.** `fetchUpcomingRows`, `shapeUpcomingMeetings`, `getUpcomingMeetings` |
| `GG/Backend/test/meetingSchedule.test.js` | **New.** Unit |
| `GG/Backend/test/upcomingMeetingsService.test.js` | **New.** Unit (shaping + query count with `t.mock.method`) |
| `GG/Backend/test/upcomingMeetingsService.db.test.js` | **New.** DB (skips without `DB_HOST`) |
| `docs/api.md` | `upcoming.meetings[]` example: `partner` as `{ id, firstName, photo }`, add `topic`, `endsAt`, `inProgress`, `joinUrl` (Q2, Q4) |

No route, controller, migration, schema change, new dependency or frontend change. The frontend widget is a separate ticket.

## 4. Steps and their tests

Each step is one commit with its tests (development.md) and leaves the app runnable.

**Prerequisite:** D6KELE-22's `localDate.js` is on `main`. Rebase onto `main` when it lands. If it hasn't landed when implementation starts, ask Ryan before depending on his branch.

| # | Step | Tests (same commit) |
|---|---|---|
| 1 | `meetingSchedule.js` | `meetingSchedule.test.js` (unit, fixed `now`): day/time parsing (full, short, mixed-case names; `HH:MM:SS`; junk → `null`); invalid/missing zone → UTC; slot later this week; earlier today and ended → next week; later today → today; in progress now; `America/New_York` vs UTC; `Pacific/Auckland` where local day ≠ UTC day; `Asia/Seoul`; DST: the Monday after US DST ends (2026-11-01) uses `-05:00`; past-midnight slot that started yesterday → in progress; creator `Asia/Seoul` + viewer `America/New_York` → same instant, viewer's offset in the string |
| 2 | `upcomingMeetingsService.js` | `upcomingMeetingsService.test.js` (unit): partner correct whether viewer is `user1` or `user2`; partner has exactly `id, firstName, photo`; creator's zone used for the slot (Q5); sorted soonest first, capped at `limit`; unparseable rows skipped; no meetings / no profile → `[]` and UTC; missing `topic`/`zoom_link` → `null`; `fetchUpcomingRows` makes exactly 3 model calls for 1 and for 10 meetings, and 2 for none (`t.mock.method`). `upcomingMeetingsService.db.test.js` (DB): seed two users (`test+<random>@example.com`) + a third user's meeting; values match seeded rows; **the third user's meeting is never returned**; rows deleted and pools closed in `after` |
| 3 | `docs/api.md` example (Q2, Q4) | — (docs only) |

Then run `npm run verify` (with `DB_HOST=127.0.0.1` for the DB test) and `npm run lint` (baseline 6 errors / 67 warnings; add none).

## 5. Manual check

Against the Docker DB: a scratch script (not committed) calls `getUpcomingMeetings` for two users in different zones (`America/New_York`, `Asia/Seoul`), with meetings today-ended, today-later, in progress and next week. Compare `startsAt` with the Schedule page for the creator. Check that the 3 queries take well under the 2 s budget. An end-to-end HTTP check waits for D6KELE-19's route.

## 6. Hand-off to D6KELE-19 (Davis)

- Call `getUpcomingMeetings(req.user.id)` and put the result at `upcoming.meetings`.
- The HTTP tests (401 without a session; another user's meetings never returned) belong to D6KELE-19's `dashboard.http.test.js`, using `createApp({ sessionStore: new session.MemoryStore() })` and a seeded, signed session cookie as in `test/auth.http.test.js` (001a).
- The item shape differs from api.md's current example (Q2, Q4). Davis to confirm (§8).

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| The team later prefers a different slot-zone rule (Q5) | The slot zone is one argument to `getNextOccurrence`; switching is a one-line change in `shapeUpcomingMeetings` |
| Cross-zone partners see a dashboard time that differs from the Schedule grid (which shows raw wall-clock) | Accepted with Q5. Making the Schedule page convert too is a follow-up ticket |
| Bad `default_time_zone` values in the DB | `normalizeTimeZone` → UTC; tested |
| DBs missing `topic`/`zoom_link` | Same fallback as `meetingController`; fields become `null`; tested |
| `localDate.js` (D6KELE-22) not merged yet | Prerequisite in §4; ask Ryan rather than copying it |
| D6KELE-19 wants a different shape | Shaping is one pure function; changing it doesn't touch the queries |

## 8. Decisions

Decided by the ticket owner, Brock Stoller, on 2026-10-23, under the ticket-questions process in D6KELE-22's plan (D5: the owner decides; changes that touch another owner's ticket are flagged to that person).

| # | Question | Decision |
|---|---|---|
| Q1 | Ship the route before 001a? | **Moot.** This ticket ships no route; `GET /api/dashboard/summary` is D6KELE-19's (Davis) |
| Q2 | Extra fields `topic`, `endsAt`, `inProgress`, `joinUrl` (not in api.md's example) | **Add them** (needed for the "Join" button, user-flows.md step 6) and update api.md's example. **Flagged to Davis (D6KELE-19)** |
| Q3 | Include `upcoming.pending` counts? | **No.** Separate ticket; D6KELE-23 is about conversations |
| Q4 | Partner as a string (api.md example) or `{ id, firstName, photo }` (api.md rule)? | **The object**; fix api.md's example. **Flagged to Davis (D6KELE-19)** |
| Q5 | Whose time zone is a stored slot in? | **The creator's (`user1_id`)**, rendered in the viewer's zone. Alternatives considered: viewer's zone (two partners get different instants); a `timeZone` column on `MeetingModel` (most correct, bigger scope, possible follow-up) |

---

## Review

| | |
|---|---|
| Davis (D6KELE-19) on Q2/Q4 and the hand-off (§6) | |
| Ryan (D6KELE-22) on reusing `localDate.js` | |
| Approved to implement? | ☐ Yes ☐ Yes with changes ☐ No |
