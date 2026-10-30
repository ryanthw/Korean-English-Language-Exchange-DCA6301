# Task 022 — Activity feed events and read endpoint (backend)

| | |
|---|---|
| Source | Jira **D6KELE-49** "Activity feed events and read endpoint - Backend" (Epic D6KELE-4, Sprint 1). DDD Table 5 (activity feed). Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/home-dashboard.md](../features/home-dashboard.md) → Widgets (Activity feed), Rules (Activity feed writers), "Integration contract (Sprint 1)" (`ActivityItem`, `ActivityEventType`, `POST /api/dashboard/activity/read`, `recordEvent` / `getActivityFeed`, reserved migration 27, Stubs), [data-model.md](../data-model.md) (`ActivityEvent`), [security.md](../security.md) (feed: `recipientId` only), [api.md](../api.md), [development.md](../development.md) → "Writing tests" |
| Owner / reviewers | Owner: Daniel Lim. Reviewers: Ryan Walker, Davis Ryan (D6KELE-19 `getSummary`) |
| Branch | `task/022-activity-feed` |
| Plan | [022-activity-feed-plan.md](022-activity-feed-plan.md) |
| Depends on | Nothing blocking. D6KELE-19 (merged): `dashboardRoutes.js`, `homeDashboardController.js`, the `activity` stub. D6KELE-21 / PR #25 (open, same owner): also adds a writer in `messageService.js` (plan D1). D6KELE-50 (feed UI, same owner) consumes this |

## Why

The dashboard's activity feed (DDD Table 5) shows the 20 newest things that happened to the user: messages, postcards, friend requests, challenges, team invites, badges, scheduled meetings and completed quests. Nothing records those events yet, so `getSummary` returns the empty `activity: []` stub and the feed widget (D6KELE-50) has nothing to show.

## Scope

**In scope**

1. **Table:** migration `27create-ActivityEvent.cjs` (number reserved), model, `database/schema.mysql.sql`. Columns per data-model.md, index (`recipientId`, `createdAt`), utf8mb4, FKs: `recipientId` CASCADE, `actorId` SET NULL.
2. **`src/Service/activityFeedService.js`:**
   - `recordEvent({ recipientId, actorId, eventType, entityType, entityId, previewText }, { transaction })`: truncates `previewText` to 120 chars. Non-fatal (logs, never throws).
   - `getActivityFeed(userId, { limit = 20 })` → contract `ActivityItem[]`, newest first, actor as `PublicUser` (one query for all actors).
   - `markRead(userId, ids)`: only the caller's rows.
3. **Writers** (an event for the recipient, in the same call that creates the source row): message (`messageService.js`), postcard (`postcardService.js`), friend request (`APIController.js` `INSERT INTO FriendRequest`), challenge (`challengeRoutes.js` create), team invite (`teamRoutes.js` `findOrCreate`, only when created), badge earned (`milestoneService.js` `UserBadge.create`, actor `null`), meeting scheduled (`APIController.createMeeting`, for the other participant), quest completed (`questRoutes.js`, actor `null`). Search for other creators of these rows before finishing.
4. **`POST /api/dashboard/activity/read`** per contract in `dashboardRoutes.js`.
5. **Replace the `activity` stub** in `getSummary`.

**Out of scope**

- The UI (D6KELE-50), push or real-time notifications, backfilling old events, retention/cleanup.

## Acceptance criteria (from the ticket)

1. Each of the 8 actions creates exactly one event for the right recipient (tests per writer, or one HTTP test per route).
2. A failing `recordEvent` never fails the original action.
3. The feed returns ≤ 20 newest, only the caller's. `read` ignores other users' ids.
4. Migration up/down works.
5. `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. Tests ship in the same commit as the code. The new migration runs on a freshly bootstrapped DB and `down` works.
