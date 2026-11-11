# Task 039 — Up next pending items shown ~5 hours early (backend)

| | |
|---|---|
| Source | Jira **D6KELE-70** "Dashboard Up next shows pending items about 5 hours too early (createdAt time-zone offset) - Backend" (Bug, Epic D6KELE-4). Found in the D6KELE-54 production smoke test (2026-11-04) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → `UpcomingSummary` / `PendingItem.createdAt`, [architecture.md](../architecture.md) |
| Owner / reviewers | Owner: Ryan Walker. Reviewers: TBD |
| Branch | `task/039-pending-createdat-timezone` |
| Plan | [039-pending-createdat-timezone-plan.md](039-pending-createdat-timezone-plan.md) |

## Why

A friend request sent at 00:26 EST (05:26 UTC) on 2026-11-04 came back in the recipient's `upcoming.pending.items[0].createdAt` as `2026-11-03T19:26:04-05:00`, 5 hours early. The activity feed for the same event was right.

## Acceptance criteria (from the ticket)

1. The root cause is identified and written in the PR, with the production `time_zone` values.
2. A pending item created "now" is returned with `createdAt` within a few seconds of the real time, in the viewer's zone. A unit/DB test covers a non-UTC zone (e.g. `America/New_York`) and a `raw` row.
3. Other `upcoming` timestamps (meeting `startsAt`/`endsAt`) are checked and unaffected, or fixed.
4. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings.
