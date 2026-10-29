# Task 007 — Implementation Plan: Dashboard "Up next" (upcoming conversations, backend)

| | |
|---|---|
| Task | Jira **D6KELE-23**, "Retrieve upcoming conversations (backend)". Iteration Plan Feature 3, US1. No `docs/tasks/007-*.md` task file; the scope is the ticket plus the Integration contract in [features/home-dashboard.md](../features/home-dashboard.md) |
| Owner | Brock Stoller |
| Proposed by | Claude Code (Opus 5.5), 2026-10-19. Rewritten 2026-10-25 for the Integration contract |
| Inputs read | AGENTS.md; docs/README.md, api.md, security.md, data-model.md, development.md ("Writing tests", "Known issues"); features/home-dashboard.md (Integration contract, Team decisions 2026-10-23); tasks/001 and 003 plans; `origin/task/005-recommendations` plan (rule 1, the `bind` finding); the repository |
| Branch | `task/007-upcoming-conversations` |
| Status | **Approved by the ticket owner, Brock Stoller, 2026-10-25 (Q1 → A). Steps 1–3 implemented 2026-10-25 (§9). Step 4 waits for D6KELE-19.** |

**History.** Drafted as "003", then renumbered to "004". Both numbers were taken by other tickets before this plan was pushed. The first two drafts made their own decisions on fields, pending counts and the slot time zone. The team's Integration contract (D6KELE-43, 2026-10-23) replaced them, and this plan follows the contract.

## 1. Contract (what this ticket must return)

From home-dashboard.md → Integration contract. Where it and api.md differ, the contract wins.

```js
// src/Service/upcomingService.js (D6KELE-23)
getUpcoming(userId, { at = new Date() } = {}) → Promise<Upcoming>
```

```ts
interface PublicUser { id: number; firstName: string; photo: string | null }  // photo = useraccount.profileImage
interface Upcoming {
  meetings: { id: number; partner: PublicUser; startsAt: string; endsAt: string; topic: string | null }[];  // ≤ 5, next 7 days, soonest first
  pending: {
    friendRequests: number; challenges: number; teamInvites: number; callInvites: number;  // counts of all pending items
    items: PendingItem[];              // ≤ 10 newest friend requests, challenges and team invites (not call invites)
  };
}
interface PendingItem {
  type: 'friendRequest' | 'challenge' | 'teamInvite';
  id: number;                          // what the existing accept/decline endpoints take
  from: PublicUser;                    // requester / challenger / inviter
  detail: string | null;               // challenge: gameType; team invite: team name; friend request: null
  createdAt: string;
}
```

- Empty shape: `{ meetings: [], pending: { friendRequests: 0, challenges: 0, teamInvites: 0, callInvites: 0, items: [] } }`.
- **Meeting times:** `startsAt` is the next occurrence of the weekly slot at or after now, read as wall-clock time in the **viewer's** `UserProfile.default_time_zone` (UTC if unset), with that zone's offset. That's what the Schedule page shows. Partners in different zones see the same wall-clock time, a known limitation this sprint.
- Timestamps are ISO-8601 with offset. `createdAt` is formatted in the viewer's zone too.
- `userId` is always the session user. D6KELE-19's `getSummary` passes `req.user.id`, and nothing from the request.
- **Assembly** (D6KELE-19) runs `getUpcoming` in parallel with the other sections and uses the empty shape if it throws. D6KELE-47 rule 1 reads `upcoming.meetings` (soonest meeting, `startsAt − now ≤ meetingSoonHours`).
- No other user's email or private fields (Acceptance).

## 2. What I found in the repository

| Finding | Consequence | Evidence |
|---|---|---|
| Meetings are weekly slots: `day_of_week` (`'Monday'`…), `start_time`/`end_time` (`TIME`). `user1_id` is the creator, `user2_id` the partner. Both columns are indexed | Compute each slot's next occurrence. The partner is the other `user*_id`. A weekly slot always recurs within 7 days, so the "next 7 days" filter keeps every meeting and the cap of 5 is what limits the list | `models/MeetingModel.js`; `schema.mysql.sql` (`meeting_slot_unique`, `MeetingModel_user2`); `Schedule.tsx:337–356` |
| Some deployed DBs lack `topic`/`zoom_link`; `meetingController` falls back to raw SQL on `Unknown column` | Same fallback; `topic` → `null` | `controller/meetingController.js:16–30` |
| `localDate.js` (task 003, merged) has `normalizeTimeZone` | Reuse it; no new zone validation, no date library (contract "Shared helpers") | `Service/localDate.js:26` |
| The user's zone is read with `db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'] })` | Same call | `Service/progressService.js:129` |
| **Pending friend requests**: `FriendRequest` with `recipientId = me`, `status = 'pending'` | Count + newest rows; `from` = requester | `models/FriendRequest.js`; v5 inbox query `controller/APIController.js:1020` |
| **Pending challenges**: `Challenge` with `challengedId = me`, `status = 'pending'`. v5 marks pending challenges older than **24 h** as `expired` **lazily**, only when the challenge routes run | Filter `createdAt ≥ at − 24 h` so expired-but-not-yet-updated challenges don't show. The dashboard GET doesn't write | `route/challengeRoutes.js:120–133` |
| **Pending team invites**: `TeamInvite` with `inviteeId = me`, `status = 'pending'`; `Team.name` for `detail` | Join `Team` in the same query | `models/TeamInvite.js`; `route/teamRoutes.js:463` |
| **Pending call invites**: `VideoCallInvite` with `calleeId = me`, `status = 'ringing'`. Rings older than **45 s** become `missed`, also lazily | Count only `createdAt ≥ at − 45 s` | `route/callInviteRoutes.js:8–16, 50`; index `(calleeId, status)` |
| **`VideoCallInvite` has no migration and isn't in `schema.mysql.sql`.** It only exists where server startup ran `sequelize.sync()`, so a DB built from the dump + migrations (CI) doesn't have it | On "table doesn't exist", `callInvites` is `0` instead of failing the whole section. Adding the migration is the existing DDD Table 6 clean-up, out of scope | `src/migrations/` (none); development.md "Known issues"; data-model.md:130 |
| Sequelize 6.33 formats `Date` **replacements** in the process's local zone (found by task 005) | Use model `where` with `Op.gte` or `bind` for time cutoffs, never `replacements` | `005-recommendations-plan.md` (on its branch) |
| D6KELE-19 (`getSummary`, `EMPTY_SECTIONS`, route) isn't on main yet | If it lands first, this PR replaces the `upcoming` stub with the real call (contract "Stubs"). Otherwise D6KELE-19 calls `getUpcoming` | `Service/dashboardService.js` (v5 only) |

## 3. Design

### 3.1 Files

| File | Change |
|---|---|
| `GG/Backend/src/Service/meetingSchedule.js` | **New.** Pure: `parseSlot`, `nextOccurrence(slot, at, timeZone)`, `formatInZone(date, timeZone)` |
| `GG/Backend/src/Service/upcomingService.js` | **New.** `getUpcoming` + `EMPTY_UPCOMING`; DB layer `fetchUpcomingRows`; pure shapers `shapeMeetings`, `shapePending` |
| `GG/Backend/src/Service/dashboardService.js` | Only if D6KELE-19 has merged: replace the `upcoming` stub with `getUpcoming(userId, { at })` |
| `GG/Backend/test/meetingSchedule.test.js` | **New.** Unit |
| `GG/Backend/test/upcomingService.test.js` | **New.** Unit (shapers, query count) |
| `GG/Backend/test/upcomingService.db.test.js` | **New.** DB (skips without `DB_HOST`) |
| `docs/features/home-dashboard.md` | Only if Q1 changes the contract |

No route, controller, migration, schema change, config change, new dependency or frontend change.

### 3.2 Next occurrence (`meetingSchedule.js`)

1. `parseSlot`: day name (`Monday`/`mon`/`MONDAY`) and `HH:MM[:SS]` times. Unparseable → `null`, and that row is skipped (logged, not a 500).
2. Take `at` as wall-clock fields in the viewer's zone (`Intl.DateTimeFormat#formatToParts`).
3. Pick today's or a later day's occurrence: the first one whose **start** is ≥ `at` (contract wording; Q1 → A, so a meeting that has started shows next week's occurrence). `end_time ≤ start_time` means the slot runs past midnight, so `endsAt` falls on the next day.
4. Local wall-clock → instant using the zone's offset, re-checked once so occurrences across a DST change get the right offset. A wall-clock time that doesn't exist (spring-forward gap) moves forward by the gap.
5. `formatInZone` → `YYYY-MM-DDTHH:MM:SS±HH:MM`.

### 3.3 Queries (`fetchUpcomingRows`)

A fixed **10 queries** whatever the data size (home-dashboard.md: fixed count, no N+1). All are indexed by the user's column. Independent ones run with `Promise.all`:

| # | Query | Index |
|---|---|---|
| 1 | `UserProfile.findByPk(userId)` → zone | PK |
| 2 | Meetings where `user1_id = me OR user2_id = me` (with the `Unknown column` fallback) | both user columns |
| 3–4 | `FriendRequest.findAndCountAll` pending, `recipientId = me`, newest 10 | `FriendRequest_recipient` |
| 5–6 | `Challenge.findAndCountAll` pending, `challengedId = me`, `createdAt ≥ at − 24 h`, newest 10 | `Challenge_challenged` |
| 7–8 | `TeamInvite.findAndCountAll` pending, `inviteeId = me`, newest 10, `include: Team (name)` | `TeamInvite_invitee` |
| 9 | `VideoCallInvite.count` ringing, `calleeId = me`, `createdAt ≥ at − 45 s` (0 if the table is missing) | `(calleeId, status)` |
| 10 | One `UserAccount.findAll({ where: { id: [...] }, attributes: ['id', 'firstName', 'profileImage'] })` for every meeting partner and pending sender | PK |

Query 10 is skipped when there are no ids. The `attributes` list is the only place user fields are read, so no email can leak.

The 24 h and 45 s windows copy v5's constants (`challengeRoutes.js`, `callInviteRoutes.js`). Services can't import from routes, so they're named constants in `upcomingService.js` with a comment pointing at the source. A follow-up could move all three to one config.

### 3.4 Shaping (pure)

- `shapeMeetings({ viewerId, timeZone, meetings, usersById }, at)` → next occurrences, soonest first, max 5. If a partner's account is missing, the row is skipped.
- `shapePending({ timeZone, friendRequests, challenges, teamInvites, callInvites, usersById })` → the 4 counts, plus `items`: the three lists merged, newest `createdAt` first, max 10, each with `from` as a `PublicUser` and `detail` per type. Counts are the full counts from `findAndCountAll`, not `items.length`.
- `photo`: `profileImage`, or `null` if empty.

## 4. Steps and their tests

Each step is one commit with its tests (development.md) and keeps the app runnable.

| # | Step | Tests (same commit) |
|---|---|---|
| 1 | `meetingSchedule.js` | `meetingSchedule.test.js` (unit, fixed `at`): day/time parsing (full, short, mixed case; `HH:MM:SS`; junk → `null`); bad or missing zone → UTC; slot later this week; earlier today → next week; later today → today; starts exactly at `at` → today; `America/New_York`, `Asia/Seoul`, `Pacific/Auckland` (local day ≠ UTC day); **midnight**: `at` = 23:30 Mon in New York (Tue in UTC), slot Mon 23:45 → today in New York; past-midnight slot (`end ≤ start`) → `endsAt` next day; DST: the Monday after US DST ends (2026-11-02) uses `-05:00`, the week before uses `-04:00`; spring-forward gap time; output string has the zone's offset |
| 2 | `upcomingService.js`: meetings part (`shapeMeetings`, queries 1, 2, 10) and `getUpcoming` returning empty `pending` | `upcomingService.test.js` (unit): partner correct whether the viewer is `user1` or `user2`; `partner` has exactly `id, firstName, photo`; empty `profileImage` → `null`; soonest first, max 5; unparseable rows skipped; no meetings / no profile → empty shape and UTC; missing `topic` → `null`. `upcomingService.db.test.js` (DB): seed users (`test+<random>@example.com`) and meetings; values match the rows; **a meeting between two other users is never returned**; `Unknown column` fallback not exercised (the test DB has the columns), noted |
| 3 | Pending part (`shapePending`, queries 3–9, query 10 extended) | Unit: counts vs items (12 friend requests → count 12, items ≤ 10); merge order across the three types; `detail` per type; `from` is a `PublicUser`; missing `VideoCallInvite` table → `callInvites: 0`, other sections intact; query count is **10** for a user with data and fewer for an empty user, independent of row count (`t.mock.method`). DB: only incoming items (an outgoing friend request isn't counted); accepted/declined not counted; a challenge from 25 h ago and a 60 s-old ring are not counted, recent ones are; another user's items never appear; **no `email` anywhere in the JSON** |
| 4 | Only if D6KELE-19 has merged: wire `getUpcoming` into `getSummary` | Extend D6KELE-19's summary test: `upcoming` is no longer the empty stub for a seeded user |

Then run `npm run verify` (with `DB_HOST=127.0.0.1` so the DB tests run) and `npm run lint` (baseline 6 errors / 67 warnings; add none). DB tests delete their rows and close the pools in `after`.

## 5. Manual check

Against the Docker DB, a scratch script (not committed) calls `getUpcoming` for `test@test.com` and a second user in `Asia/Seoul`, with meetings today-ended, today-later and next week, plus a friend request, a challenge and a team invite. Compare `startsAt` with the Schedule page and the counts with the Friends / Challenges / Teams pages. The time is logged (budget ≤ 2 s for the whole summary). An end-to-end HTTP check waits for D6KELE-19's route.

## 6. Risks

| Risk | Mitigation |
|---|---|
| CI's DB has no `VideoCallInvite` | `callInvites: 0` on "table doesn't exist"; tested. The DB test for call invites skips if the table is absent |
| v5's lazy expiry windows change | Named constants with a pointer to the source; DB tests cover the edges |
| Time-zone bugs around midnight / DST | Pure function with fixed-`at` tests for each case; no `replacements` with dates |
| Bad `default_time_zone` values | `normalizeTimeZone` → UTC |
| Merge conflict with D6KELE-19 in `dashboardService.js` | Only step 4 touches it, one line. Whichever merges second resolves it |

## 7. Questions

| # | Question | Options | Recommendation |
|---|---|---|---|
| Q1 | **A meeting in progress.** The contract says `startsAt` is the next occurrence "at or after now". Read literally, a call that started 10 minutes ago disappears from "Up next" and shows up as next week's. | **A.** Follow the contract literally. **B.** Keep the current occurrence until `endsAt`, with `startsAt` in the past. Contract text changes, no type change. D6KELE-47 rule 1 then sees Δ < 0 and shows "in 1 hour" unless it treats Δ ≤ 0 as "now" (Ryan). D6KELE-14 can show "Now" when `startsAt ≤ now < endsAt`. | **Superseded by B in the task 013 / PR #17 review (2026-10-29): the backend keeps an occurrence until its end.** Originally decided: A (Brock Stoller, 2026-10-25). Follow the contract as written, as D6KELE-47 rule 1 assumes: once a meeting has started, the list shows its next week's occurrence. No contract change |

Decisions from the earlier drafts (extra `inProgress`/`joinUrl` fields, no pending counts, the creator's time zone) are **withdrawn**. The contract decided them.

---

## Review

| | |
|---|---|
| Owner decision on Q1 (and who was told) | A: keep the contract as written. **D6KELE-14 (Up next UI) is affected:** while a call is in progress the meeting has started, so the list shows next week's date for it. The UI must not assume in-progress meetings appear (no "Now" state from this data). The D6KELE-14 owner needs to be told (PR #10 review; tick when done: ☐) |
| Reviewed by / date | Brock Stoller (ticket owner), 2026-10-25 |
| Approved to implement? | ☒ Yes ☐ Yes with changes ☐ No |

## 9. Implementation notes (2026-10-25)

- Steps 1–3 are done; step 4 is skipped because D6KELE-19 hasn't merged. When it does, `getSummary` replaces its `upcoming` stub with `getUpcoming(userId, { at })`.
- `emptyUpcoming()` is exported as a function, so callers never share one mutable empty object.
- Unparseable meeting rows are skipped by the shaper (it stays pure); `getUpcoming` logs a `console.warn` with the meeting id for each (added after PR #10 review).
- PR #10 review: dropped the 7-day elapsed-time filter in `shapeMeetings` (it hid a just-started meeting in the week the clocks go back; `nextOccurrence` already limits to 7 local days; test added); `parseDay` matches the first 3 letters like Schedule; comment reworded.
- `MeetingModel`'s foreign keys point at `UserProfile`, not `useraccount`, so every meeting participant has a profile row. The DB test tests the UTC fallback with an invalid zone (`Not/AZone`). The unit test covers a missing profile.
- The query count is checked against real SQL in the DB test: 10 with data, 9 for a user with no meetings or pending senders.
- Checks: `npm run verify` 206/206 with `DB_HOST=127.0.0.1` and 171/171 without (the DB suites skip themselves); `npm run lint` at the baseline, 6 errors / 67 warnings. Tests run on Node 26 and Node 22. Manual check against the dev DB for `test@test.com` (§5): both meetings land on the right day in UTC (empty zone), 17 ms, no emails.

