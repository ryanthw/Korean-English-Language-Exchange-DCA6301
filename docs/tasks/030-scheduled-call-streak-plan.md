# Task 030 plan — Count scheduled-meeting calls toward the streak

Status: **agent-proposed; awaiting team review.**

Jira D6KELE-59 (follow-up to D6KELE-21 / PR #25, task 021, decision D1). Branch `task/030-scheduled-call-streak`. Number 030 was free on origin (tasks and branches) on 2026-11-08; migration number 33 is the next free one (29–31 are on `task/026-tutor-backend`, 32 on main).

## Findings

1. `callInviteRoutes.js` accept records `callsCompleted` for direct calls only. Scheduled calls (`/call/:meetingId`, channel `meeting-<id>`) have no server-side "connected" event.
2. `AgoraCall.tsx` already knows when the partner's stream appears (`client.on('user-published')`, after `client.subscribe`). Direct calls use the same page with `meetingId = "direct-…"`, so the report must be skipped unless `meetingId` is numeric.
3. `MeetingModel` is a **weekly recurring slot**, not a dated event. So "once per user per meeting per local day" is the right dedupe key: the same meeting can legitimately count again next week.
4. `recordActivity(userId, deltas, { transaction })` rethrows when given a transaction, and is non-fatal without one.
5. Routes in `api.js` get `req.user.id` from `requireAuth`; the existing `/meetings/:userId` route uses `self('params.userId')`.

## Decision (D1): where to store the "already counted" state

| Option | Notes |
|---|---|
| **(a) New table `MeetingCallActivity` (recommended)** | PK (`userId`, `meetingId`, `activityDate`). `INSERT IGNORE`: `affectedRows = 1` means first report today. Atomic across Passenger processes, no read-then-write race. No change to a shared table |
| (b) Column on `UserDailyActivity` | Can't key by meeting; two meetings on one day would need a list. Rejected |
| (c) Column on `MeetingModel` | One row per meeting for two users and many days. Rejected |

**Recommendation: (a).** `activityDate` is the caller's local date (same zone rule as `recordActivity`), so "once per local day" matches the streak's day. No FK on `meetingId` (meetings are deleted by field values and rows are tiny; orphans are harmless). `userId` has an FK to `useraccount` with CASCADE like the other dashboard tables.

## Behavior

`POST /api/v1/meetings/:meetingId/connected` — no body, identity from `req.user.id`.

1. `meetingId` not a positive integer → 400 `VALIDATION_ERROR`.
2. Meeting not found → 404 `NOT_FOUND`. Caller isn't `user1_id`/`user2_id` → 403 `FORBIDDEN`. Nothing is recorded in either case.
3. In one transaction: read the caller's `default_time_zone`, compute the local date, `INSERT IGNORE` into `MeetingCallActivity`; if it inserted, `recordActivity(userId, { callsCompleted: 1 }, { transaction, at })`; commit.
4. Already counted today → 204, nothing changes.
5. Any DB error → roll back (so the dedupe row isn't left without the count), log, and still answer **204**: "a recording failure never breaks the call". The client retries on its next visit, since the dedupe row was rolled back.
6. Success → 204 (empty body).

The new logic lives in `Service/meetingCallService.js` (`recordMeetingConnected(userId, meetingId, { at })` returns `{ status: 'recorded' | 'duplicate' | 'forbidden' | 'notFound' }`). The route and controller stay thin. Not listed in `PUBLIC_API_ROUTES`, so unauthenticated → 401 comes from the global middleware.

Frontend: `reportMeetingConnectedApi(meetingId)` in `meetingsApi.ts` (shared `http` client, errors swallowed by the caller). In `AgoraCall.tsx`, in the `user-published` handler after `subscribe`, if `/^\d+$/.test(meetingId)` and a `connectedReportedRef` is false, set it and fire-and-forget. The ref is per page visit (the ticket's "once per call page visit"); camera changes re-run the effect but not the ref. No UI text is added, so no `t()` strings.

## Files

| File | Change |
|---|---|
| `GG/Backend/src/migrations/33create-MeetingCallActivity.cjs` | **New**, with `down` |
| `GG/Backend/src/models/MeetingCallActivity.js` | **New** (auto-loaded by `models/index.js`) |
| `GG/Backend/database/schema.mysql.sql` | Add the table |
| `GG/Backend/src/Service/meetingCallService.js` | **New** |
| `GG/Backend/src/controller/meetingController.js` | Add `reportMeetingConnected` |
| `GG/Backend/src/route/api.js` | `router.post('/meetings/:meetingId/connected', …)` |
| `GG/Frontend/src/api/meetingsApi.ts` | `reportMeetingConnectedApi` |
| `GG/Frontend/src/app/components/AgoraCall.tsx` | Report once when the remote stream first appears (scheduled meetings only) |
| `docs/api.md` | Document the endpoint |
| `docs/data-model.md` | Document `MeetingCallActivity` |
| `docs/features/home-dashboard.md` | Rules → UserDailyActivity writers: scheduled calls are now counted |

## Tests (same commit as the code)

`GG/Backend/test/meetingConnected.http.test.js` (needs `DB_HOST`, same pattern as `streakWriters.http.test.js`):

- participant (user1 and user2) → 204 and `callsCompleted` +1 in **their own zone's** local date; the partner's row is untouched.
- second report the same day → 204, no change; a different meeting the same day counts separately.
- non-participant → 403, no rows; unknown meeting → 404; bad id → 400.
- unauthenticated → 401 (runs without a DB).
- identity: a `userId` in the body or query is ignored; only the session user is recorded.
- failure: mock `db.UserProfile.findByPk` to throw → 204, no `UserDailyActivity` and no `MeetingCallActivity` row, error logged.

`meetingCallService.test.js` (no DB) isn't planned: the logic is all SQL. Add `meetingCallActivity` to the existing migration/model DB check if there is one.

## Verification

`cd GG/Backend && npm run verify && npm run lint`; `npm run migrate` on a fresh DB, then `db:migrate:undo` to confirm `down`; `cd GG/Frontend && npm run lint && npm run verify`. Manual: two browsers in one scheduled meeting; check both `UserDailyActivity` rows, refresh, rejoin. Anything I can't run (no DB, no Agora keys) will be reported as not run.

## Risks and notes

- **Dependent on PR #25** (merged, `bf188f9`).
- A user who joins a meeting and is alone is never counted; the report fires on the **partner's** stream, so each person's report depends on seeing the other. If one side's `user-published` is missed (e.g. partner has camera permissions denied and never publishes), that side isn't counted. Using `user-joined` too would count a partner who joined without publishing; I'm using `user-published` as the ticket's "both see each other's video" criterion.
- Weekly slots mean the same meeting id counts once per local day, not once ever.
- Not handled (out of scope): `callMinutes`, direct calls, D6KELE-53 #3.
- Tell the D6KELE-21 owner (Daniel Lim) the docs note changed.
- Unrelated: `022-tutor-eval*` files, `GG/Backend/scripts/tutor-eval.mjs` and docs edits were untracked/uncommitted on the local `main`; I left them untouched (the tracked edits are in `git stash`, and my copy of `docs/tasks/018-recommendations-frontend-plan.md` was moved to the session scratchpad because it now exists on origin).
