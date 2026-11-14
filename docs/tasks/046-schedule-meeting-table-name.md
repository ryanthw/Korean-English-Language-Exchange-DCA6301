# Task 046: AI Assistant scheduleMeeting uses the wrong table name (D6KELE-61)

**Jira:** [D6KELE-61](https://dca-6301.atlassian.net/browse/D6KELE-61) (Bug) · **Owner:** Davis · **Found in:** D6KELE-49 (PR #26)

## Problem

`GG/Backend/src/mcp/tools/scheduleMeeting.js` names the meetings table `meetingmodel` in two raw SQL queries, but the table is `MeetingModel` (migration 08, `database-import-all-in-one.sql`, `database/schema.mysql.sql`). On Linux MySQL, table names are case-sensitive by default (`lower_case_table_names=0`): CI and probably the Georgia Tech Plesk server. Windows and macOS dev machines don't show it.

- The time-slot conflict check: `SELECT * FROM meetingmodel …`
- Creating the meeting: `INSERT INTO meetingmodel …`

Expected impact: the conflict check throws "Table … doesn't exist", the tool returns "Error checking for scheduling conflicts", and the AI Assistant never schedules a meeting.

## Scope

- Both queries use the model's table name (`db.Meeting.getTableName()`, which also respects `MEETING_TABLE_NAME`), or go through the model.
- Keep the activity-feed event added in D6KELE-49 (task 022). It needs the new meeting's id.
- Add a DB test that calls the tool directly (no Gemini).

**Out of scope:** other raw SQL that hard-codes `MeetingModel` with the right casing (`APIController.js:118`, `meetingController.js:35`); the tool's other behavior (name lookup, overlap logic, logging).

## Acceptance criteria

1. Both queries use the model's table name (no hard-coded `meetingmodel` or `MeetingModel`).
2. A DB test (runs in CI on Linux MySQL) calls `scheduleMeeting` for two friends with overlapping availability. It checks that one `MeetingModel` row is created and that one `meeting` ActivityEvent is created for the other user.
3. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings.

## Refs

`test/scheduleMeetingActivity.test.js` (mocked because of this bug) · `APIController.js` `createMeeting` (uses `db.Meeting.create`) · `upcomingService.fetchMeetings` (uses `quoteIdentifier(db.Meeting.getTableName())`).
