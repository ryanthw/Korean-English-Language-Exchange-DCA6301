# Task 022 plan — Activity feed events and read endpoint (backend)

Status: **agent-proposed, waiting for review by the ticket owner (Daniel Lim).** No code written yet. D1–D6 need a decision; the recommendation is marked.

Task: [022-activity-feed.md](022-activity-feed.md) · Jira D6KELE-49

## What the code does today (findings)

1. **Ready to plug in:** `dashboardRoutes.js` and `homeDashboardController.js` exist (D6KELE-19). `dashboardService.SECTION_LOADERS.activity` is `null` (`// D6KELE-49 → activityFeedService.getActivityFeed`), so every summary has `activity: []`. Migration number 27 is free and reserved for this task (26 is the last on `main`).
2. **Each source row has one creation point, except quests:**

   | Event | Where the row is created | Recipient | Actor |
   |---|---|---|---|
   | `message` | `messageService.handleMessageModel` → `MessageModel.create` (from `POST /api/v1/messages` and legacy `POST /Message`) | the other chat participant (needs a `ChatModel` lookup; the service only gets `chatId`) | sender |
   | `postcard` | `postcardService` → `PostcardModel.create` | `receiverId` | `senderId` |
   | `friend_request` | `APIController.addTrueFriend` → raw `pool.execute` upsert (`INSERT … ON DUPLICATE KEY UPDATE`), 201 only for a new or re-opened pending request | `userId2` | `userId1` |
   | `challenge` | `challengeRoutes.js` `POST /` → `Challenge.create` | `challengedId` | `challengerId` |
   | `team_invite` | `teamRoutes.js` `POST /send-invite` → `TeamInvite.findOrCreate` (an existing non-pending invite is reset to `pending`) | `inviteeId` | `inviterId` |
   | `badge_earned` | `milestoneService.checkAndAwardBadges` → `UserBadge.create` (the only creator) | the user | `null` |
   | `meeting` | `APIController.createMeeting` → `Meeting.create` (two branches: with and without `topic`/`zoom_link`), **and** the v5 AI Assistant's `scheduleMeeting` tool (`mcp/tools/scheduleMeeting.js`, a raw `INSERT INTO meetingmodel`, called from `aiAssistantController` through `mcp/client.js`, in process when the MCP server is off) | `user2_id` (the caller / the assistant's user is `user1_id`) | `user1_id` |
   | `quest_completed` | **4 places:** individual quests in `questRoutes.js` `POST /user/increment` and `gameLogicRoutes.incrementQuests`; team quests in `questRoutes.js` `POST /team/increment` and `gameLogicRoutes.incrementTeamQuests` | the user (team: see D2) | `null` |

   I searched for other creators of these rows (`create`, `findOrCreate`, `bulkCreate`, `upsert`, raw `INSERT`): none in `src/` besides the ones above (seeders and migrations excluded). The search is how the AI Assistant's meeting tool turned up. `removeTrueFriend` also writes `FriendRequest` but sets `status = 'removed'`, so it isn't a request.
3. **No transactions at these call sites:** none of the 8 creators uses a Sequelize transaction (the friend request uses the raw `mysql2` pool), so "in the same call" means right after the row is created, in the same request.
4. **Shared helpers to reuse:** `upcomingService.toPublicUser(row)` → `{ id, firstName, photo }` and `meetingSchedule.formatInZone(date, zone)` (ISO-8601 with the user's offset, as the contract requires for timestamps; `upcoming.pending.items[].createdAt` already uses it).
5. **`PostcardModel` has no migration** (development.md → Known issues), like `VideoCallInvite`: CI's database doesn't have the table. The postcard writer test has to create it with the model's `sync()` if it's missing and drop it afterwards (the pattern from task 021's `streakWriters.http.test.js`).
6. **Overlap with PR #25** (task 021, open): it adds `recordActivity(senderId, { chatMessages: 1 })` to the same function in `messageService.js`. Both changes are a few lines after `MessageModel.create`.
7. **The contract has two lines that disagree for transactions:** `recordEvent` is "non-fatal (logs, never throws), like `dailyActivityService.recordActivity`", but `recordActivity` rethrows when given a `transaction`. Finding 3 means no caller passes one today.
8. **`entityType` values aren't fixed by the contract** (`entityType: string`). The D6KELE-10 fixture (`dashboardFixture.ts`) already uses `message`, `friendRequest`, `challenge`, `teamInvite`, `badge`, `postcard`. D6KELE-50 needs them to know where a click goes.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Branch base, given PR #25 also edits `messageService.js` (finding 6) | (a) Branch from `main`. Whichever of #25 and this PR merges second resolves a small conflict (keep both writers). (b) Stack on `task/021-streak-tracking` | **(a)**: the PR stays reviewable on its own; the conflict is a few adjacent lines and both PRs are mine |
| D2 | Team quests (finding 2) | (a) A `quest_completed` event for **every current team member** when a team quest completes (one `bulkCreate`). (b) Individual quests only | **(a)**: the ticket lists quest completion without excluding team quests, and every member contributed. Members who join later don't get past events |
| D3 | `entityType` / `entityId` / `previewText` per event (finding 8; contract addition) | See the table below | **As listed**: reuses the fixture's names, so D6KELE-50 can map each one to a route. I'll add the table to the contract and update the fixture if anything differs |
| D4 | `recordEvent` with a `transaction` (finding 7) | (a) Never throws, with or without a transaction: logs and returns `false` (the contract's "never throws"). (b) Rethrow inside a transaction, like `recordActivity` | **(a)**: no caller passes a transaction (finding 3), and a feed event isn't worth rolling back a message or a challenge. I'll reword the contract line so it doesn't point at `recordActivity`'s rethrow |
| D5 | Friend request re-opened (a declined/removed pair re-requested; the upsert returns 201) | (a) Event on every 201, because each is a new pending request the recipient has to answer. (b) Only the first time a pair is created | **(a)**: the recipient sees a new request in Up next, so the feed should show it too. A request already pending returns 409, so there are no duplicates |
| D6 | Team invite reset to `pending` (an earlier declined invite to the same team, finding 2) | (a) Event when created **or** reset from a non-pending status. (b) Only when created (the ticket's wording) | **(a)**: to the invitee it's a new invite, and it shows in Up next again. Re-sending an invite that's already pending creates no event (no duplicates). This widens the ticket's "only when created" slightly, for the same reason |

**D3 — event details:**

| `eventType` | `entityType` | `entityId` | `previewText` (≤ 120, truncated server-side) |
|---|---|---|---|
| `message` | `message` | message id | the message text |
| `postcard` | `postcard` | postcard id | the postcard message, or `''` |
| `friend_request` | `friendRequest` | `FriendRequest.id` (looked up by the pair after the upsert) | `''` |
| `challenge` | `challenge` | challenge id | the `gameType` key (e.g. `term-matching`), like `PendingItem.detail` |
| `team_invite` | `teamInvite` | invite id | the team name |
| `badge_earned` | `badge` | badge id | the badge name |
| `meeting` | `meeting` | meeting id | the topic, or `''` |
| `quest_completed` | `quest` | quest id | the quest title |

Small details (my call, listed for the report):
- **No self-events:** no event when the recipient is the actor or missing.
- **One helper per writer site:** each site calls `recordEvent` after the create succeeds; the message writer's chat lookup is inside its own try/catch.
- **Feed query:** `ORDER BY createdAt DESC, id DESC LIMIT 20`, then one `UserAccount` query for all actor ids, plus the user's time zone for `createdAt`: 3 queries. An actor whose account was deleted is `null` (`SET NULL`), like a system event.
- **Read endpoint:** `ids` must be an array of 1–50 positive integers, otherwise 400 `{ code: 'VALIDATION_ERROR' }` (the dismiss endpoint's format). The update is `WHERE recipientId = caller AND id IN (…)`, so other users' ids are silently ignored. 204 either way.

## Files

| File | Change |
|---|---|
| `GG/Backend/src/migrations/27create-ActivityEvent.cjs` | **New.** Table per data-model.md (`eventType` ENUM of the 8 types, `entityType` VARCHAR(30), `previewText` VARCHAR(120) NOT NULL default `''`, `isRead` default false, timestamps), index `(recipientId, createdAt)`, FKs `recipientId` CASCADE / `actorId` SET NULL, utf8mb4. `down` drops it |
| `GG/Backend/src/models/ActivityEvent.js` | **New.** Model (auto-loaded by `models/index.js`) |
| `GG/Backend/database/schema.mysql.sql` | Add the table |
| `GG/Backend/src/Service/activityFeedService.js` | **New.** `ACTIVITY_EVENT_TYPES`, `truncatePreview`, `shapeActivityItem` (pure), `parseReadIds` (pure), `recordEvent`, `recordEvents` (bulk, for team members), `getActivityFeed`, `markRead` |
| `GG/Backend/src/Service/dashboardService.js` | `activity` loader → `getActivityFeed` |
| `GG/Backend/src/controller/homeDashboardController.js`, `route/dashboardRoutes.js` | `POST /activity/read` |
| Writers: `Service/messageService.js`, `Service/postcardService.js`, `controller/APIController.js` (`addTrueFriend`, `createMeeting`), `mcp/tools/scheduleMeeting.js`, `route/challengeRoutes.js`, `route/teamRoutes.js`, `Service/milestoneService.js`, `route/questRoutes.js`, `route/gameLogicRoutes.js` | `recordEvent` after each create (the AI tool's meeting id comes from the `INSERT` result) |
| `docs/features/home-dashboard.md` | Contract: the D3 table, D2/D5/D6 notes, and the D4 wording of `recordEvent` |
| `docs/api.md` | The read endpoint's 400 cases |
| Tests | See below |

## Steps (each leaves the app runnable, tests in the same commit)

1. Migration + model + schema. Run `npm run migrate` on a fresh bootstrapped DB, then `db:migrate:undo` and migrate again.
2. `activityFeedService.js` + unit and DB tests.
3. Read endpoint + `activity` loader + HTTP tests.
4. Writers, a few per commit (message, postcard, friend request, meeting; then challenge, team invite; then badge, quests), each with its HTTP test.
5. Docs (contract table and notes, api.md), full verification on a fresh CI-style database, PR.

## Tests and verification

| Test | Covers |
|---|---|
| `activityFeedService.test.js` (unit): `truncatePreview` (≤ 120, `null`/non-string → `''`, multi-byte characters not split), `shapeActivityItem` (contract keys only, actor `null`, `createdAt` with the user's offset), `parseReadIds` (valid, empty, > 50, non-integers, strings, negatives, non-array) | AC3 |
| `activityFeedService.db.test.js`: `recordEvent` saves one row and truncates; a bad row (unknown recipient) returns `false` without throwing; `getActivityFeed` returns ≤ 20 newest of 25, only the caller's, actors as `PublicUser` with no private fields; `markRead` only touches the caller's rows | AC2, AC3 |
| `activityEvents.http.test.js`: one HTTP call per writer route (send message, send postcard, friend request, challenge, team invite, schedule meeting, finish a game that completes a quest and earns a badge, team quest increment), plus a direct call of the AI tool `scheduleMeeting` (no Gemini) → exactly one event for the right recipient(s) with the D3 fields, and none for the actor; a 409 duplicate friend request or a re-sent pending invite adds nothing | AC1 |
| Same file: `db.ActivityEvent.create` mocked to throw → every writer route still succeeds and saves its source row | AC2 |
| Same file: `POST /api/dashboard/activity/read`: 401 without a session, 400 cases, 204 marks only the caller's ids, and the next summary shows them `isRead: true`; the summary's `activity` is the feed | AC3 |
| Migration: up on a freshly bootstrapped DB, `db:migrate:undo` drops it, up again | AC4 |

`PostcardModel` and `VideoCallInvite` tables: created with `sync()` in the test only if missing (finding 5). Then `npm run verify` on a fresh CI-style database and `npm run lint` (no new warnings).

## Risks

- **Write volume:** one extra insert per message (plus one `ChatModel` lookup). Fine at our scale, and the same pattern as the chat activity writer.
- **Merge conflict with PR #25** in `messageService.js` (D1): a few adjacent lines; whichever merges second keeps both.
- **Contract additions** (D3 table, D4 wording): D6KELE-50 is mine, so no other ticket owner is affected; I'll mention them in the PR for Ryan and Davis.
- **Retention:** the table grows forever (cleanup is out of scope). The `(recipientId, createdAt)` index keeps the feed query fast.
