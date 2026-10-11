# Feature: Personalized Home Dashboard

Iteration Plan Feature 3. Sources: DDD Table 2, Table 5, Figure 6, the "loading the Home Dashboard" example.

## Purpose

A motivating landing page (`/home`, replacing the content of `DashboardHome.tsx`) that shows progress, what's next, and recommendations, **in one request**.

## Widgets and data sources (DDD Table 5)

| Widget | Source | New table? |
|---|---|---|
| XP, level, badges | `useraccount`, `UserBadge`, `Badge` | No |
| Streak, 30-day progress chart, speaking time | `UserDailyActivity` | Yes |
| Vocabulary learned | `TutorVocabulary` (terms / mastered) | Yes |
| Upcoming meetings | `MeetingModel`, converted to the user's time zone | No |
| Pending requests & invites | `FriendRequest`, `VideoCallInvite`, `TeamInvite`, `Challenge` (status pending) | No |
| Recommended partners | Matchmaking Service, computed live; only `visibility = Show`; public fields only | No |
| Suggested quests | `Quest`, `UserQuestProgress` (active, not complete) | No |
| Tutor practice prompts | `TutorScenario` for the user's target language/level + unmastered `TutorVocabulary` | Yes |
| Activity feed | `ActivityEvent` for `recipientId = me` | Yes |

## Rules

- **One request:** `GET /api/dashboard/summary` (api.md). Target **≤ 2 s** server time. Use a fixed number of queries (no N+1), and don't scan full `GameSession`/`TutorMessage` tables. That's why `UserDailyActivity` exists.
- **Streak** = consecutive local dates with a `UserDailyActivity` row with any activity, ending today or yesterday (so the streak isn't shown as broken before the user has practiced today). Dates use `UserProfile.default_time_zone`.
- **Recommendations:** 3–5 total across partners/quests/tutor prompts, **rule-based** (no AI call on page load). Partner recommendations exclude existing friends and users with a pending request.
- **Activity feed writers:** the server inserts an `ActivityEvent` (for the recipient) when the following are created: message, postcard, friend request, challenge, team invite, badge earned, meeting scheduled, quest completed. Insert it in the same service call that creates the source row. Preview ≤ 120 chars.
- **`UserDailyActivity` writers:** game submit, tutor message, call end. Upsert by (`userId`, local date).
- Empty states for new users (no activity, no matches) with a call to action (complete profile / start a tutor session).
- All strings EN/KO via the translation helper.

## Team decisions (2026-10-11)

- **Activity feed:** the 20 newest events. Read events stay visible but dimmed.
- **Backfill:** the `UserDailyActivity` migration fills `xpEarned` and `gamesCompleted` from existing `GameSession` rows (grouped by user and local date in `UserProfile.default_time_zone`, UTC if unset). Speaking, tutor and call columns start at 0. The migration's `down` drops the table.
- **Layout:** follow the team's UI prototype (design/ui-spec.md).

## Acceptance

- A user with games, meetings and requests sees correct counts matching the DB. Another user's data never appears.
- The response contains no email addresses or private profile fields of other users.
- The streak doesn't break at UTC midnight for a user in `Asia/Seoul` or `America/New_York`.
- The endpoint responds in ≤ 2 s on a seeded DB of ≥ 1,000 users / 50,000 game sessions.
