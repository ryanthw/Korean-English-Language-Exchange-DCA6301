# Feature: Personalized Home Dashboard

Iteration Plan Feature 3 (User Stories 1 and 2). Sources: DDD Table 2, Table 5, Figure 6, the "loading the Home Dashboard" example; Iteration Plan Feature 3 acceptance criteria.

> **US1:** As a language learner, I want a home dashboard that shows my progress and activity in one place, so that I can see how I'm improving and stay motivated.
> **US2:** As a language learner, I want the dashboard to suggest what to do next based on my activity, so that I always know the most useful way to practice without searching through the app.

## Purpose

A motivating landing page (`/home`) that replaces the static link cards in `DashboardHome.tsx` with progress, social stats, milestones, recommendations and an activity feed, all loaded **in one request**. **Quick links** to the main sections (Discover, Partners, Chat, Schedule, Games, AI Tutor, Postcards) stay on the page (IP US1 AC1).

## Widgets and data sources

| Widget | Contents | Source | New? |
|---|---|---|---|
| Learning stats (IP US1 AC2) | Words learned, games played, level + XP progress bar, average pronunciation score | Words = `TutorVocabulary` terms + correct answers in `term-matching` `GameSession`s (approximate: v5 doesn't store individual game words). Games = `GameSession` count (completed). Level/XP = `useraccount`. Pronunciation = average `score` of completed `pronunciation-drill` `GameSession`s | Partly (`TutorVocabulary`) |
| Social stats (IP US1 AC3) | Total friends; messages sent and calls/meetings this week; most active partner (most messages exchanged in the last 30 days) | `FriendRequest` (accepted), `MessageModel` + `ChatModel`, `VideoCallInvite` (accepted) + `MeetingModel` | No |
| Streak (IP US1 AC4) | Consecutive days with ≥ 1 practice activity: **chat message, call, game, or tutor message** | `UserDailyActivity` | Yes |
| Trends (IP US1 AC5) | A chart of XP earned and practice activities over time, with a **7-day / 30-day / all-time** toggle (daily bars for 7/30 days, weekly bars for all-time) | `UserDailyActivity` | Yes |
| Milestones (IP US1 AC6) | Recently earned badges + the **next 1–2 badges closest to being earned**, with progress bars | `milestoneService.getAllBadgesWithProgress` (existing) | No |
| Up next (DDD Table 5) | Upcoming meetings (in the user's time zone); pending friend requests, challenges, team invites, call invites | `MeetingModel`, `FriendRequest`, `Challenge`, `TeamInvite`, `VideoCallInvite` | No |
| Recommendations (IP US2) | 3–5 cards, each with a reason and a one-tap action | Rules below + `RecommendationDismissal` | Yes (dismissals) |
| Activity feed (DDD) | 20 newest events; read ones dimmed | `ActivityEvent` | Yes |

## Recommendation rules (IP US2)

Generated on every dashboard load (no AI call, no caching), so they reflect what the user just did (AC5). Each rule produces a card `{ key, priority, reason, action: { label, route } }`. `key` identifies the specific suggestion (e.g., `say-hi:31`, `badge:grammar-guru`) for dismissal.

| Priority | Rule (condition → card) | Action |
|---|---|---|
| 1 | Meeting starts within the next 24 h → "Your call with {name} is in {n} hours" | Schedule |
| 2 | Streak ≥ 2 days and no activity yet today (local time) → "Practice today to keep your {n}-day streak" | Games or AI Tutor |
| 3 | A friend is **online** → "Say hi to {name}" (at most 1 card) | Chat |
| 4 | No friends online and no tutor session today → "Practice with the AI Tutor" + a scenario for the user's level | AI Tutor (scenario preselected) |
| 5 | No accepted friends → "Find a language partner" + top match from the Matchmaking Service | Discover |
| 6 | A badge ≥ 60 % complete → "{n} more {activity} to earn {badge}" | Games |
| 7 | Weak area: average pronunciation score < 70 over the last 5 drills → "Try a Pronunciation Drill" | Games |
| 8 | Active quest not completed → quest card | Games |
| 9 | No game played today → "Play a game today" | Games |

- Show the top **3–5** by priority (time-sensitive first, AC3). Drop dismissed keys.
- **Online** = the friend has a session (task 001) active in the last 5 minutes. (v5's `useraccount.loggedIn` is never cleared, so it can't be used.) Rule 3 depends on task 001.
- **Dismiss (AC4):** `POST /api/dashboard/recommendations/:key/dismiss` stores `(userId, key, dismissedUntil = now + 24 h)` in `RecommendationDismissal`. That card doesn't return before then.
- Thresholds (60 %, 70, 24 h) live in `game-runtime.json` under `dashboard`, not in code.
- Card text is EN/KO via `t()` (AC6). Names come from data.

## Rules

- **One request:** `GET /api/dashboard/summary` (api.md). Target **≤ 2 s** server time (IP US1 AC7). Use a fixed number of queries (no N+1), and don't scan full `GameSession`/`TutorMessage` tables per request. That's why `UserDailyActivity` exists. (The words-learned and pronunciation aggregates read `GameSession` with the existing `userId,status` index. If they exceed the budget, cache them in `UserDailyActivity`.)
- **Streak** = consecutive local dates with any activity in `UserDailyActivity`, ending today or yesterday (not shown as broken before the user has practiced today). Dates use `UserProfile.default_time_zone` (UTC if unset).
- **`UserDailyActivity` writers:** every XP award (game, quest, challenge bonus), game submit, tutor message, chat message sent, call end. Upsert by (`userId`, local date) through `dailyActivityService.recordActivity`. Task 003 adds the XP/game writers. The streak task adds chat and call writers, and the tutor tasks add tutor writers.
- **Activity (trend chart)** = one per practice session, per local day: `gamesCompleted + tutorSessions + callsCompleted + (chatMessages > 0 ? 1 : 0)`. Scheduling a meeting isn't an activity; the call when it happens is. Chatting with friends counts once per day (task 003, D6).
- **Activity feed writers:** the server inserts an `ActivityEvent` (for the recipient) when the following are created: message, postcard, friend request, challenge, team invite, badge earned, meeting scheduled, quest completed. Insert it in the same service call that creates the source row. Preview ≤ 120 chars.
- **Empty states (IP US1 AC8):** each widget has a friendly empty state with an action (e.g., "Complete your first game to start tracking progress"), never zeros-only or an error.
- All strings EN/KO via `t()` (IP US1 AC9).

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
