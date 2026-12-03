# Feature: Personalized Home Dashboard

Iteration Plan Feature 3 (User Stories 1 and 2). Sources: DDD Table 2, Table 5, Figure 6, the "loading the Home Dashboard" example; Iteration Plan Feature 3 acceptance criteria.

> **US1:** As a language learner, I want a home dashboard that shows my progress and activity in one place, so that I can see how I'm improving and stay motivated.
> **US2:** As a language learner, I want the dashboard to suggest what to do next based on my activity, so that I always know the most useful way to practice without searching through the app.

## Purpose

A motivating landing page (`/home`) that replaces the static link cards in `DashboardHome.tsx` with progress, social stats, milestones, recommendations and an activity feed, all loaded **in one request**. **Quick links** to the main sections (Discover, Partners, Chat, Schedule, Games, AI Tutor, Postcards) stay on the page (IP US1 AC1).

## Widgets and data sources

| Widget | Contents | Source | New? |
|---|---|---|---|
| Profile summary (team decision 2026-10-23) | The user's first name, photo, native/target language and proficiency, with a link to edit the profile. "Complete your profile" when it's incomplete | `useraccount` (`firstName`, `profileImage`), `UserProfile` | No |
| Quick links (IP US1 AC1) | Static links to the main sections | None (static) | No |
| Learning stats (IP US1 AC2) | Words learned, games played, level + XP progress bar, average pronunciation score | Words = `TutorVocabulary` terms + correct answers in `term-matching` `GameSession`s (approximate: v5 doesn't store individual game words). Games = `useraccount.gameStats.games_played` (counts games from before `GameSession` was written for the Games page; task 003, D2). Level/XP = `useraccount`. Pronunciation = average `score` of completed `pronunciation-drill` `GameSession`s | Partly (`TutorVocabulary`) |
| Social stats (IP US1 AC3) | Total friends; messages sent and calls/meetings this week; most active partner (the friend with the most messages exchanged in the last 30 days) | `FriendRequest` (accepted), `MessageModel` + `ChatModel`, `UserDailyActivity.callsCompleted` (written by D6KELE-21) | No |
| Streak (IP US1 AC4) | Consecutive days with ≥ 1 practice activity: **chat message, call, game, tutor message, or checked journal entry** (journal: planned, task 063) | `UserDailyActivity` | Yes |
| Trends (IP US1 AC5) | A chart of XP earned and practice activities over time, with a **7-day / 30-day / all-time** toggle (daily bars for 7/30 days, weekly bars for all-time) | `UserDailyActivity` | Yes |
| Milestones (IP US1 AC6) | Recently earned badges + the **next 1–2 badges closest to being earned**, with progress bars | `milestoneService.getAllBadgesWithProgress` (existing) | No |
| Up next (DDD Table 5) | Upcoming meetings (in the user's time zone); pending friend requests, challenges, team invites, call invites. Friend requests, challenges and team invites can be accepted or declined inline (team decision 2026-10-23) | `MeetingModel`, `FriendRequest`, `Challenge`, `TeamInvite`, `VideoCallInvite` | No |
| Recommendations (IP US2) | 3–5 cards, each with a reason and a one-tap action | Rules below + `RecommendationDismissal` | Yes (dismissals) |
| Activity feed (DDD) | 20 newest events; read ones dimmed | `ActivityEvent` | Yes |

## Recommendation rules (IP US2)

Generated on every dashboard load (no AI call, no caching), so they reflect what the user just did (AC5). Each rule produces a card `{ key, priority, reasonKey, params, action: { route } }` (exact shape in "Integration contract" below). `key` identifies the specific suggestion (e.g., `say-hi:31`, `badge:7`) for dismissal.

| Priority | Rule (condition → card) | Action |
|---|---|---|
| 1 | Meeting starts within the next 24 h → "Your call with {name} is in {n} hours" | Schedule |
| 2 | Streak ≥ 2 days and no activity yet today (local time) → "Practice today to keep your {n}-day streak" | Games or AI Tutor |
| 3 | A friend is **online** → "Say hi to {name}" (at most 1 card) | Chat |
| 4 | No friends online and no tutor session today → "Practice with the AI Tutor" + a scenario for the user's level | AI Tutor (scenario preselected) |
| 5 | No accepted friends → "Find a language partner" + top match from the Matchmaking Service | Discover |
| 6 | A badge ≥ 60 % complete → "{n} more {activity} to earn {badge}" | Games |
| 7 | Weak area: average pronunciation score < 70 over the last 5 drills → "Try a Pronunciation Drill" | Games |
| 8 | Active quest not completed → quest card | Games → Quests view (`/games?view=quests&quest=<id>`, task 076) |
| 9 | No game played today → "Play a game today" | Games |

- Show the top **3–5** by priority (time-sensitive first, AC3). Drop dismissed keys.
- **One card per rule** (rule 1: the soonest meeting; rule 3: the most recently active friend; rule 6: the badge closest to done; rule 8: the quest closest to done). If a rule's first candidate is dismissed, its next one is used.
- **Fewer than 3 cards → fill** with the closest badge from `milestones.next` at any ratio, then `find-partner` even when the user has friends. Never re-add `play-today` (finishing a game must remove it, AC5). Fewer than 3 is still possible (task 005, owner decision 2026-10-25).
- **Rule 7** fires only once the user has a full window (`weakPronunciationWindow`) of completed drills. Until drills store a real pronunciation score, `score` is v5's `completed / total × 100` (client-reported), so card text shouldn't claim accuracy (task 005 review, 2026-10-26). **Rule 8** counts any active individual quest not completed, applying the daily/weekly reset read-only (`questService.questNeedsReset`, the same rule game submits use; task 005, task 076). Quests advance when a solo game is submitted (`POST /api/games/submit`, task 076).
- **Online** = the friend has a session (task 001) active in the last 5 minutes. (v5's `useraccount.loggedIn` is never cleared, so it can't be used.) Rule 3 depends on task 001.
- **Dismiss (AC4):** `POST /api/dashboard/recommendations/:key/dismiss` stores `(userId, key, dismissedUntil = now + 24 h)` in `RecommendationDismissal`. That card doesn't return before then.
- Thresholds (60 %, 70, 24 h) live in `game-runtime.json` under `dashboard`, not in code.
- Rule 4 links to `/tutor`, which doesn't exist until the AI Tutor UI ships (Sprint 2). It stays off while `dashboard.tutorEnabled` is `false` (the default).
- Card text is EN/KO via `t()` (AC6). Names come from data.

## Rules

- **One request:** `GET /api/dashboard/summary` (api.md). Target **≤ 2 s** server time (IP US1 AC7). Use a fixed number of queries (no N+1), and don't scan full `GameSession`/`TutorMessage` tables per request. That's why `UserDailyActivity` exists. (The words-learned and pronunciation aggregates read `GameSession` with the existing `userId,status` index. If they exceed the budget, cache them in `UserDailyActivity`.)
- **Streak** = consecutive local dates with practice in `UserDailyActivity` (`gamesCompleted + tutorSessions + callsCompleted + chatMessages + tutorMessages + journalEntries > 0`; XP alone isn't practice, and neither are journal re-checks, `journalChecks`), ending today or yesterday (not shown as broken before the user has practiced today). Dates use `UserProfile.default_time_zone` (UTC if unset). `streakService.getStreak` reads the last 366 local days, so a streak shows at most 366 (task 021).
- **`UserDailyActivity` writers:** every XP award (game, quest, challenge bonus), game submit, tutor message, chat message sent, call end. Upsert by (`userId`, local date) through `dailyActivityService.recordActivity`. Task 003 adds the XP/game writers. The streak task (021) adds chat and call writers, and the tutor tasks add tutor writers. **Calls (task 021, D1):** `callsCompleted` +1 for both users when a direct call invite is accepted (the server's only "connected" signal). **Scheduled-meeting calls (task 030, D6KELE-59):** `AgoraCall` reports `POST /api/v1/meetings/:meetingId/connected` once per page visit, when the partner's stream first appears. The server adds `callsCompleted` +1 for the **caller only**, in their own time zone, once per user per meeting per local day (dedupe in `MeetingCallActivity`). Joining alone, refreshing or rejoining the same day adds nothing. `callMinutes` stays 0 (no call-end event).
- **Activity (trend chart)** = one per practice session, per local day: `gamesCompleted + tutorSessions + callsCompleted + (chatMessages > 0 ? 1 : 0) + journalEntries`. Scheduling a meeting isn't an activity; the call when it happens is. Chatting with friends counts once per day (task 003, D6). `journalEntries` is at most 1 per day: the day's first checked journal entry, which also gives `JOURNAL_DAILY_XP` once (task 063, [writing-journal.md](writing-journal.md)).
- **Activity feed writers:** the server inserts an `ActivityEvent` (for the recipient) when the following are created: message, postcard, friend request, challenge, team invite, badge earned, meeting scheduled, quest completed. Insert it in the same service call that creates the source row. Preview ≤ 120 chars. Details (task 022):
  - No event when the recipient is the actor. A friend request gets an event on every 201 (new or re-opened; a pending one is a 409). A team invite gets one when it's created or a declined/accepted one is sent again (re-sending a pending invite adds none). A completed team quest gives every current team member an event.
  - Meetings: from `createMeeting` and from the AI Assistant's `scheduleMeeting` tool, for `user2_id`.

  | `type` | `entityType` | `entityId` | `preview` | `actor` |
  |---|---|---|---|---|
  | `message` | `message` | message id | message text | sender |
  | `postcard` | `postcard` | postcard id | postcard message or `''` | sender |
  | `friend_request` | `friendRequest` | `FriendRequest.id` | `''` | requester |
  | `challenge` | `challenge` | challenge id | `gameType` key (e.g. `term-matching`) | challenger |
  | `team_invite` | `teamInvite` | invite id | team name | inviter |
  | `badge_earned` | `badge` | badge id | badge name | `null` |
  | `meeting` | `meeting` | meeting id | topic or `''` | `user1_id` |
  | `quest_completed` | `quest` | quest id | quest title | `null` |
- **Empty states (IP US1 AC8):** each widget has a friendly empty state with an action (e.g., "Complete your first game to start tracking progress"), never zeros-only or an error.
- All strings EN/KO via `t()` (IP US1 AC9).

## Integration contract (Sprint 1)

Added for D6KELE-43 (2026-10-23) so every dashboard ticket can be built and tested before the tickets it depends on land. **If a ticket needs to change anything in this section, update this file in the same PR and tell the owners of the affected tickets.** Where this section and the api.md example differ, this section wins.

### Ticket map

| Summary section | Backend ticket → function | Frontend ticket → component |
|---|---|---|
| (page, layout, fetching) | D6KELE-19 → `dashboardService.getSummary` + route | D6KELE-10 → `HomeDashboard.tsx` (layout), D6KELE-24 → `dashboardApi.ts` + `useDashboardSummary` |
| `profile` | D6KELE-19 → `dashboardService.getProfileSummary` | D6KELE-16 → `ProfileSummaryCard` |
| `learning` | D6KELE-22 → `progressService.getLearningProgress` | D6KELE-13 → `LearningStatsCard` (includes `LevelProgressBar`) |
| `trends` | D6KELE-22 → `progressService.getTrends` | D6KELE-45 → `TrendsChart` |
| `streak` | D6KELE-21 → `streakService.getStreak` | D6KELE-11 → `StreakCard` |
| `social` | D6KELE-44 → `socialStatsService.getSocialStats` | D6KELE-46 → `SocialStatsCard` |
| `milestones` | D6KELE-44 → `milestoneService.getDashboardMilestones` | D6KELE-46 → `MilestonesCard` |
| `upcoming` | D6KELE-23 → `upcomingService.getUpcoming` | D6KELE-14 → `UpNextCard`; D6KELE-51 → inline Accept/Decline |
| `recommendations` | D6KELE-47 → `recommendationService.getRecommendations` + dismiss endpoint | D6KELE-48 → `RecommendationsSection` |
| `activity` | D6KELE-49 → `activityFeedService.getActivityFeed` + read endpoint + event writers | D6KELE-50 → `ActivityFeed` |
| (none) | none | D6KELE-17 → `QuickLinks`; D6KELE-18 → `DashboardEmptyState` + empty-state copy |

### Response types

`GG/Frontend/src/api/dashboardApi.ts` exports exactly these types (D6KELE-24 owns the file; until it merges, frontend tickets copy the types from here). The backend returns exactly this JSON. Dates are `YYYY-MM-DD` in the user's time zone; timestamps are ISO-8601 with offset.

```ts
export type DashboardRange = '7d' | '30d' | 'all';

/** Any user other than the caller. Never add email, age or other private fields. */
export interface PublicUser { id: number; firstName: string; photo: string | null }

export interface DashboardSummary {
  profile: ProfileSummary;
  learning: LearningStats;
  social: SocialStats;
  streak: Streak;
  trends: Trends;
  milestones: Milestones;
  upcoming: Upcoming;
  recommendations: Recommendation[];   // 0–5, highest priority first
  activity: ActivityItem[];            // 0–20, newest first
}

export interface ProfileSummary {
  firstName: string;
  photo: string | null;                // useraccount.profileImage
  nativeLanguage: string | null;       // UserProfile.native_language
  targetLanguage: string | null;       // UserProfile.target_language
  proficiency: string | null;          // UserProfile.target_language_proficiency
  profileComplete: boolean;            // false if there is no UserProfile row or no target_language
}

export interface LearningStats {
  wordsLearned: number; gamesPlayed: number;
  xp: number; level: number; xpIntoLevel: number; xpPerLevel: number;   // see api.md for xpPerLevel
  avgPronunciationScore: number | null;                                // null until the first drill
}

export interface SocialStats {
  friends: number;                     // accepted FriendRequest rows
  messagesThisWeek: number;            // messages the user sent since Monday 00:00 local time (any chat, self-chats included)
  callsAndMeetingsThisWeek: number;    // sum of UserDailyActivity.callsCompleted since Monday (local)
  mostActivePartner: PublicUser | null; // current friend with the most messages exchanged (both directions) in the last 30 days
}

export interface Streak { days: number; practicedToday: boolean }

export interface Trends {
  range: DashboardRange; bucket: 'day' | 'week';
  points: { date: string; xpEarned: number; activities: number }[];  // date = day, or Monday of the week
}

export interface Milestones {
  recent: { badgeId: number; name: string; icon: string | null; tier: string; earnedAt: string }[];          // ≤ 3, newest first
  next: { badgeId: number; name: string; icon: string | null; tier: string; progress: number; goal: number }[]; // ≤ 2, highest progress/goal first
}

export interface Upcoming {
  meetings: { id: number; partner: PublicUser; startsAt: string; endsAt: string; topic: string | null }[];  // ≤ 5, next 7 days, soonest first
  pending: {
    friendRequests: number; challenges: number; teamInvites: number; callInvites: number;  // counts of all pending items
    items: PendingItem[];              // ≤ 10 newest friend requests, challenges and team invites (not call invites)
  };
}
export interface PendingItem {
  type: 'friendRequest' | 'challenge' | 'teamInvite';
  id: number;                          // FriendRequest.id / Challenge.id / TeamInvite.id: what the existing accept/decline endpoints take
  from: PublicUser;                    // requester / challenger / inviter
  detail: string | null;               // challenge: gameType; team invite: team name; friend request: null
  createdAt: string;
}

export type RecommendationReason =
  | 'meetingSoon' | 'streakAtRisk' | 'sayHi' | 'tryTutor' | 'findPartner'
  | 'badgeClose' | 'weakPronunciation' | 'questActive' | 'playGameToday' | 'journalToday';
export interface Recommendation {
  key: string;                         // dismissal key, see the rules table below
  priority: number;                    // 1 (most urgent) … 9
  reasonKey: RecommendationReason;     // the frontend turns this + params into EN/KO text and a button label
  params: Record<string, string | number>;
  action: { route: string };           // SPA route to open
}

export type ActivityEventType =
  | 'message' | 'postcard' | 'friend_request' | 'challenge'
  | 'team_invite' | 'badge_earned' | 'meeting' | 'quest_completed';
export interface ActivityItem {
  id: number; type: ActivityEventType;
  actor: PublicUser | null;            // null for system events (badge earned, quest completed)
  preview: string;                     // ≤ 120 chars, may be ''
  entityType: string; entityId: number | null;
  isRead: boolean; createdAt: string;
}
```

**Recommendation keys and params** (D6KELE-47 produces them, D6KELE-48 renders them):

| Priority | `reasonKey` | `key` | `params` | `action.route` |
|---|---|---|---|---|
| 1 | `meetingSoon` | `meeting:{meetingId}` | `name`, `hours` (rounded up, ≥ 1) | `/schedule` |
| 2 | `streakAtRisk` | `streak` | `days` | `/games` |
| 3 | `sayHi` | `say-hi:{friendId}` | `name` | `/chat/{friendId}` |
| 4 | `tryTutor` | `tutor` | none | `/tutor` (only when `dashboard.tutorEnabled`) |
| 5 | `findPartner` | `find-partner` | `name` (first name of the Matchmaking Service's top match with a language fit, swaps first (task 042); filled since task 028 when the user has no friends, and absent if there's no match or the lookup fails) | `/discover` |
| 6 | `badgeClose` | `badge:{badgeId}` | `badge`, `remaining`, `criteriaType` | `/games` |
| 7 | `weakPronunciation` | `weak-pronunciation` | `score` (drill **completion** %, see below) | `/games` |
| 8 | `questActive` | `quest:{questId}` | `quest`, `progress`, `goal` | `/games` |
| 9 | `playGameToday` | `play-today` | none | `/games` |
| 8 | `journalToday` | `journal-today` | none (shown until today's `UserDailyActivity.journalEntries` > 0; task 066, D6KELE-105) | `/journal` |

### Endpoints

| Method & path | Ticket | Request | Response | Errors |
|---|---|---|---|---|
| `GET /api/dashboard/summary?range=7d\|30d\|all` | D6KELE-19 | none (identity from `req.user.id`) | 200 `DashboardSummary`. An invalid `range` falls back to `30d` | 401 |
| `POST /api/dashboard/recommendations/:key/dismiss` | D6KELE-47 | none (`key` URL-encoded, e.g. `say-hi%3A31`) | 204 | 400 `VALIDATION_ERROR` (`key`, trimmed, isn't one of the key shapes in "Recommendation keys and params", or is > 100 chars), 401. Each dismiss also deletes the caller's expired dismissals. An empty path segment matches no route (404) |
| `POST /api/dashboard/activity/read` | D6KELE-49 | `{ ids: number[] }` (1–50 ints) | 204. Ids that aren't the caller's are ignored | 400 `VALIDATION_ERROR` (`ids` missing, empty, > 50, or not all positive integer numbers; strings are rejected), 401 |

All three live in `GG/Backend/src/route/dashboardRoutes.js`, mounted in `route/api.js` → `initAPIRoute` next to the other feature routers (`app.use('/api/dashboard', dashboardRoutes)`). Whichever ticket merges first creates the file. `app.js` already applies `requireAuth` to all of `/api` and the origin (CSRF) check to every POST (task 001a), so the router doesn't add them. Controller: `src/controller/homeDashboardController.js`. (Named before v5's `dashBoardController.js` was removed in task 001b: a name differing only in case breaks on macOS.)

Inline Accept/Decline (D6KELE-51) reuses the **existing** endpoints through the existing API modules: `friendsApi.acceptFriendRequest/rejectFriendRequest`, `challengesApi.acceptChallengeApi/declineChallengeApi`, `teamsApi.acceptTeamInvite/declineTeamInvite`. No new backend endpoint. Call invites stay with `IncomingCallNotifier` (they ring live) and appear on the dashboard only as a count. **Security dependency:** those six routes check the recipient against `body.userId`, which task 001a doesn't yet bind to the session (the per-route `self()` guards are task 001b). They need `self('body.userId')` before D6KELE-51 ships.

### Backend services

Every function takes the user id from the controller (`req.user.id`), never from the request, and an options object with `at` (the current time, injectable for tests). For a user with no data each one returns its **empty shape** (below), never `null`, and never throws for missing rows.

| Function | File | Ticket | Returns |
|---|---|---|---|
| `getSummary(userId, { range, at })` | `Service/dashboardService.js` (existing v5 file, add to it) | D6KELE-19 | `DashboardSummary` |
| `getProfileSummary(userId)` | `Service/dashboardService.js` | D6KELE-19 | `profile` |
| `getLearningProgress(userId)` | `Service/progressService.js` | D6KELE-22 (PR #4) | `learning` |
| `getTrends(userId, range, { at })` | `Service/progressService.js` | D6KELE-22 (PR #4) | `trends` |
| `getStreak(userId, { at })` | `Service/streakService.js` | D6KELE-21 | `streak` |
| `getSocialStats(userId, { at })` | `Service/socialStatsService.js` | D6KELE-44 | `social` |
| `getDashboardMilestones(userId)` | `Service/milestoneService.js` (existing, add to it) | D6KELE-44 | `milestones` |
| `getUpcoming(userId, { at })` | `Service/upcomingService.js` | D6KELE-23 | `upcoming` |
| `getRecommendations(userId, sections, { at })` | `Service/recommendationService.js` | D6KELE-47 | `recommendations` |
| `getActivityFeed(userId, { limit = 20 })` | `Service/activityFeedService.js` | D6KELE-49 | `activity` |
| `recordEvent({ recipientId, actorId, eventType, entityType, entityId, previewText }, { transaction })` | `Service/activityFeedService.js` | D6KELE-49 | writer, non-fatal: logs and returns `false`, never throws, with or without a `transaction` (unlike `recordActivity`, which rethrows inside one). `recordEvents(events)` is the bulk form (team quests) |

- **Assembly (D6KELE-19).** `getSummary` runs the independent sections in parallel, then calls `getRecommendations` with the finished `{ profile, learning, streak, social, milestones, upcoming }` so the rules don't query them again. If one section throws, it logs the error and uses that section's empty shape, so the dashboard still loads. A failed `trends` falls back to zero points ending today in **UTC** (the time-zone lookup may be what failed), so for a user east of UTC the last fallback point can be a day behind their local today: the frontend shouldn't treat the last point as "today" for highlighting.
- **Stubs.** `dashboardService.js` exports `EMPTY_SECTIONS` (the empty shapes below). Until a section's ticket merges, `getSummary` returns that section's empty shape. Each section ticket replaces its stub with the real call in its own PR.
- **Shared helpers** from task 003 (PR #4): `localDate.js` (`localDateFor`, `addDays`, `weekStart`, `dateRange`, `normalizeTimeZone`) and `dailyActivityService.recordActivity`. Use them for all local-date logic. Don't add a date library.
- **Migrations:** numbers reserved to avoid collisions: `26create-RecommendationDismissal.cjs` (D6KELE-47), `27create-ActivityEvent.cjs` (D6KELE-49). 24 = Session (merged), 25 = UserDailyActivity (PR #4).
- **Config:** `config/game-runtime.json` → `dashboard`: `meetingSoonHours` (24), `onlineWindowMinutes` (5), `badgeCloseRatio` (0.6), `weakPronunciationScore` (70), `weakPronunciationWindow` (5), `dismissHours` (24), `tutorEnabled` (false). D6KELE-47 adds the block. Missing, non-numeric or out-of-range values (not positive; ratio > 1; score > 100; window not an integer) fall back to the default.

**Empty shapes** (what a brand-new user gets):

```json
{
  "profile": { "firstName": "<from useraccount>", "photo": null, "nativeLanguage": null, "targetLanguage": null, "proficiency": null, "profileComplete": false },
  "learning": { "wordsLearned": 0, "gamesPlayed": 0, "xp": 0, "level": 1, "xpIntoLevel": 0, "xpPerLevel": 500, "avgPronunciationScore": null },
  "social": { "friends": 0, "messagesThisWeek": 0, "callsAndMeetingsThisWeek": 0, "mostActivePartner": null },
  "streak": { "days": 0, "practicedToday": false },
  "trends": { "range": "30d", "bucket": "day", "points": ["30 zero points, one per day, ending today"] },
  "milestones": { "recent": [], "next": [] },
  "upcoming": { "meetings": [], "pending": { "friendRequests": 0, "challenges": 0, "teamInvites": 0, "callInvites": 0, "items": [] } },
  "recommendations": [],
  "activity": []
}
```

`recommendations: []` above is the fallback when the section fails. A brand-new user still gets the rule cards that apply to them: `find-partner` (no friends), `play-today` (no game today) and a quest card while an active individual quest exists (task 009, D2).

### Definitions the tickets share

- **Meeting times.** `MeetingModel` stores a weekly slot (`day_of_week`, `start_time`, `end_time`), not a date. `startsAt` is the **current or next occurrence** of that slot (kept until it ends, so `startsAt` may be in the past while the meeting is running), read as wall-clock time in the viewer's `UserProfile.default_time_zone` (UTC if unset), with that zone's offset. This matches what the Schedule page shows (it uses the browser's local time). Known v5 limitation, out of scope this sprint: partners in different time zones see the same wall-clock time.
- **Online friend** (rule 3). An accepted friend with a `Session` row where `expires > now` and `updatedAt ≥ now − onlineWindowMinutes`. Sessions are rolling (task 001a: `rolling: true`, and the `Session` model has Sequelize timestamps), so the store's touch moves `updatedAt` on each request. D6KELE-47 confirms this with a DB test and, if it doesn't hold, turns rule 3 off and reports it.
- **"This week"** = since Monday 00:00 in the user's time zone (`localDate.weekStart`).
- **Friends** = `FriendRequest` rows with `status = 'accepted'` where the user is requester or recipient (FriendRequest is the source of truth, data-model.md).
- **Most active partner** = the other person in `ChatModel` chats with the user (all chats with that person together, AI tutor chats excluded), ranked by messages in either direction in the last 30 days, then the most recent message, then the lower user id. Chats with oneself are skipped (task 015). Only current friends (an accepted `FriendRequest`) count, since the card links to `/chat/{id}`, which only opens chats with friends (task 017 review).
- **Milestones ranking.** `next` holds unearned badges whose goal isn't met yet; a badge that's met but not awarded yet (awards run after a game or an accepted friend request, task 037) is left out until it's awarded, so the card never shows "1/1" as a next goal. `next` ties go to the easier goal, then the lower badge id; `recent` ties to the higher badge id. A brand-new user's `next` is **not** empty while level badges are active: accounts start at level 1, which is already 1/2 of "Level 2", so it holds `Level 2 (1/2)` and `Level 5 (1/5)`. The Milestones empty state only shows when there are no active badges (task 015, D2).

### Frontend structure

Files live in `GG/Frontend/src/app/components/dashboard/`. The `/home` route renders `HomeDashboard` instead of the old link cards (D6KELE-10).

| File | Ticket | Props |
|---|---|---|
| `HomeDashboard.tsx` | D6KELE-10 (layout), D6KELE-24 (data) | none. Owns `useDashboardSummary(range)` and passes each section down |
| `dashboardFixture.ts` | D6KELE-10 | exports `dashboardFixture: DashboardSummary` (a realistic user) and `emptyDashboardFixture` (the empty shapes) |
| `ProfileSummaryCard.tsx` | D6KELE-16 | `{ data?: ProfileSummary; loading?: boolean }` |
| `LearningStatsCard.tsx` + `LevelProgressBar.tsx` | D6KELE-13 | `{ data?: LearningStats; loading?: boolean }`; `LevelProgressBar { level: number; xpIntoLevel: number; xpPerLevel: number }` |
| `StreakCard.tsx` | D6KELE-11 | `{ data?: Streak; loading?: boolean }` |
| `TrendsChart.tsx` | D6KELE-45 | `{ data?: Trends; loading?: boolean; range: DashboardRange; onRangeChange: (r: DashboardRange) => void }` |
| `SocialStatsCard.tsx` | D6KELE-46 | `{ data?: SocialStats; loading?: boolean }` |
| `MilestonesCard.tsx` | D6KELE-46 | `{ data?: Milestones; loading?: boolean }` |
| `UpNextCard.tsx` | D6KELE-14 | `{ data?: Upcoming; loading?: boolean; onChanged?: () => void }`. D6KELE-51 adds the inline actions and calls `onChanged` after one succeeds |
| `RecommendationsSection.tsx` | D6KELE-48 | `{ data?: Recommendation[]; loading?: boolean; onDismiss: (key: string) => Promise<void> }` |
| `ActivityFeed.tsx` | D6KELE-50 | `{ data?: ActivityItem[]; loading?: boolean; onMarkRead: (ids: number[]) => Promise<void> }` |
| `QuickLinks.tsx` | D6KELE-17 | none |
| `DashboardEmptyState.tsx` | D6KELE-18 | `{ icon: LucideIcon; message: string; actionLabel: string; actionTo: string }` |

Rules for every widget:

- Widgets **never fetch**. They render the props they get. Build and check them against `dashboardFixture` / `emptyDashboardFixture` until D6KELE-24 wires the real data.
- `loading` → `components/ui/skeleton` placeholders with the widget's final size (no layout jump). No data and not loading → the widget's empty state via `DashboardEmptyState` (table below). Never show a raw error. The page shows one retry banner if the request fails.
- All text through `t('English', '한국어')`. Names come from data. Reuse `components/ui/*`, theme tokens and `lucide-react`. No new UI libraries.
- Works at 360 px wide with no horizontal scroll.

`dashboardApi.ts` (D6KELE-24) exports `getDashboardSummary(range)`, `dismissRecommendation(key)` and `markActivityRead(ids)`, all through the shared `http` client. `useDashboardSummary(range)` returns `{ data, loading, error, refetch }`. Changing the range refetches the summary and keeps the other widgets showing their current data (no skeleton flash). After a dismiss, the card is removed at once (optimistic). After marking items read, they are dimmed at once.

### Empty states (D6KELE-18 owns the copy; widget owners render it)

Korean copy is a draft; Dr. Kim reviews it before release (ui-spec.md).

The copy lives in `components/dashboard/emptyStates.ts`. Widgets call `const copy = useEmptyStateCopy();` at the top of the component (not inside the empty-state branch; it's a hook) and render `<DashboardEmptyState icon={…} {...copy.<section>} />` instead of retyping the text. Each widget picks its own icon. Change the copy there and in this table together.

| Widget | Empty when | Message (EN / KO draft) | Action → route |
|---|---|---|---|
| Profile summary | `!profileComplete` | Complete your profile to get better matches / 프로필을 완성하고 더 잘 맞는 파트너를 만나 보세요 | Complete profile / 프로필 완성하기 → `/create-profile` |
| Learning stats | `gamesPlayed === 0 && wordsLearned === 0 && xp === 0` | Complete your first game to start tracking progress / 첫 게임을 완료하고 학습 기록을 시작해 보세요 | Play a game / 게임하기 → `/games` |
| Streak | `days === 0` | Practice today to start a streak / 오늘 연습하고 연속 학습을 시작해 보세요 | Start practicing / 연습 시작하기 → `/games` |
| Trends | every point has `activities === 0 && xpEarned === 0` | Your chart fills in as you practice / 연습할수록 차트가 채워져요 | Play a game / 게임하기 → `/games` |
| Social stats | `friends === 0` | Find a language partner to practice with / 함께 연습할 언어 파트너를 찾아보세요 | Discover partners / 파트너 찾기 → `/discover` |
| Milestones | `recent` and `next` both empty | Play games to earn your first badge / 게임을 하고 첫 배지를 받아 보세요 | Play a game / 게임하기 → `/games` |
| Up next | no meetings and every pending count is 0 | No upcoming calls. Schedule one with a partner / 예정된 통화가 없어요. 파트너와 일정을 잡아 보세요 | Open schedule / 일정 열기 → `/schedule` |
| Recommendations | `[]` | You're all caught up. Try a quick game / 모두 확인했어요. 가볍게 게임 한 판 어때요? | Play a game / 게임하기 → `/games` |
| Activity feed | `[]` | Nothing new yet. Say hi to a partner / 아직 새 소식이 없어요. 파트너에게 인사해 보세요 | My partners / 내 파트너 → `/partners` |

**Error banner** (`DashboardErrorBanner { onRetry, retrying? }`, placed by D6KELE-24 when the summary request fails): "We couldn't load your dashboard." / "대시보드를 불러오지 못했어요." with a "Try again" / "다시 시도" button that calls `refetch`.

### Quick links (D6KELE-17)

Discover `/discover`, Partners `/partners` (chat starts from a partner; there is no chat list route), Schedule `/schedule`, Games `/games`, Postcards `/postcards`, Profile `/view-profile`. AI Tutor `/tutor` is added when the tutor UI ships (Sprint 2).

## Team decisions (2026-10-23, D6KELE-43)

- **The whole dashboard ships in Sprint 1**, including recommendations, the activity feed, social stats, milestones and inline Accept/Decline. The sections that had no ticket were split into new tickets (ticket map above).
- **Profile summary** is a `profile` section of the one summary response (no second request).
- **Quick actions (D6KELE-17)** = static quick links only. Recommendations are a separate widget.
- **Empty states:** D6KELE-18 builds one shared `DashboardEmptyState` component and owns the copy table. Each widget owner renders it.
- **"Upcoming conversations" (D6KELE-14/23)** = the whole `upcoming` section (meetings + pending). D6KELE-23 returns the `pending.items` list; inline Accept/Decline is its own frontend ticket (D6KELE-51).

## Team decisions (2026-10-11)

- **Activity feed:** the 20 newest events. Read events stay visible but dimmed.
- **Backfill:** the `UserDailyActivity` migration fills `xpEarned` and `gamesCompleted` from existing `GameSession` rows (grouped by user and local date). Speaking, tutor, chat and call columns start at 0. The migration's `down` drops the table.
- **Dismissals:** stored server-side in a new `RecommendationDismissal` table (works across devices).
- **Layout:** follow the Figma prototype (design/ui-spec.md).

## Acceptance

Iteration Plan US1 AC1–9 and US2 AC1–6 apply as written. In addition:

- A user with games, meetings and requests sees counts that match the DB. Another user's data never appears.
- The response contains no email addresses or private profile fields of other users.
- The streak doesn't break at UTC midnight for a user in `Asia/Seoul` or `America/New_York`.
- The endpoint responds in ≤ 2 s on a seeded DB of ≥ 1,000 users / 50,000 game sessions.
- Finishing a game and returning to the dashboard removes "Play a game today". A dismissed card stays hidden for 24 h, including on another device.
