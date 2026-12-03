# Data Model

Source: DDD "Data Design → Database Use", Figures 2–6, Tables 5–6. The ERD figures in the DDD are authoritative for columns and cardinality. This file adds the rules a developer needs when changing the schema.

## Database

- MySQL 8, database `languageexchangematchmaker`, **InnoDB, utf8mb4** (Korean text and emoji). Every new table must use `utf8mb4` / `utf8mb4_unicode_ci`.
- Accessed only through Sequelize (`GG/Backend/src/models/`). `freezeTableName: true`, so the model name is the table name. Exceptions use an explicit `tableName` (e.g. `useraccount`, `AIChats`, `Transcripts`).
- Every table has Sequelize `createdAt` / `updatedAt`.

## Schema-change rules

1. **Every schema change is a migration** in `GG/Backend/src/migrations/`, named `NN<verb>-<Thing>.cjs` with the next free number (currently **32**). Use CommonJS `.cjs`, because `sequelize-cli` loads it with `require`. Ignore the legacy `.mjs` files.
2. Every migration needs a working `down`.
3. Add the matching model in `src/models/` (ESM). Declare associations in the model's `associate`.
4. Don't depend on `sequelize.sync()` (run at startup in `server.js`) to create tables. Production runs `npm run migrate` from the Plesk panel.
5. Foreign keys to `useraccount.id` on **new** tables use `ON DELETE CASCADE`, so account deletion stays correct (see `APIController.deleteUser` for the manual cascade v5 needs today).
6. Also update `GG/Backend/database/schema.mysql.sql` so a fresh install matches production (DDD Table 6).
7. Seed catalog data with a seeder in `src/seeders/` (pattern: `seeder-Quest.cjs`).

## Existing entities (v5) — summary

Full columns: DDD Figures 2–5 and `DATABASE_OVERVIEW.md`.

| Area | Tables | Notes |
|---|---|---|
| Accounts & profiles | `useraccount`, `UserProfile` (PK = FK to `useraccount.id`, 1 : 0..1), `Interest`, `UserInterest` (junction), `UserAvailability`, `MeetingModel`, `UserRatings`, `PronunciationRatings`, `UserTranslations` | `useraccount.password` is a bcrypt hash. `UserProfile.rating` is a cached average. `UserProfile.visibility` = `Show`/`Hide`. |
| Social | `FriendRequest` (**source of truth** for friendship lifecycle), `FriendsModel` (legacy list), `ChatModel` (`aiAccessAllowed`), `MessageModel`, `PostcardModel`, `PostcardRecentMediaModel`, `VideoCallInvite`, `Transcripts` + `TranscriptUsers` | `ChatModel.senderId/receiverId` are stored as text. |
| Games | `GameSession`, `Challenge`, `Badge`, `UserBadge` (UK userId+badgeId), `Quest`, `UserQuestProgress` | XP/level live on `useraccount` (`xp`, `level`, `gameStats` JSON cache). `UserQuestProgress` has a unique (userId, questId) key, `unique_user_quest`, added by migration 18. `database/schema.mysql.sql` is missing it. `questService` serializes each user's quest writes with a row lock on their `useraccount` row and claims completion with `UPDATE … WHERE completed = 0` (task 076). |
| Teams | `Team` (`ownerID`), `TeamMember`, `TeamInvite`, `TeamMatch`, `TeamQuestProgress` | |
| AI Assistant | `AIChats` (`userId`, `conversation` JSON text blob) | Stays as is. The tutor does **not** reuse it. |

## New tables (Planned) — DDD Figure 6

### `TutorScenario` — catalog, seeded by a migration (task 026)
| Column | Type | Notes |
|---|---|---|
| id | INT PK | |
| slug | VARCHAR UK | e.g. `cafe-order` |
| title_en, title_ko | VARCHAR | Both required (bilingual UI) |
| description_en, description_ko | TEXT | Shown to the learner in their UI language (G1, decided in task 026, D3). Both required |
| targetLanguage | VARCHAR | `Korean` or `English` (same strings as `UserProfile.target_language`) |
| difficulty | VARCHAR | `Beginner` / `Intermediate` / `Advanced` (same values as games) |
| systemPrompt | TEXT | Role-play instructions for the AI. **Never sent to the browser.** |
| isActive | BOOL | Inactive scenarios are hidden |

Seed: migration `31seed-TutorScenario.cjs` upserts the rows of `src/data/tutorScenarios.cjs` by `slug` (task 026, D2: production runs migrations, not seeders). After a prompt is edited there, add a new migration that calls `upsertTutorScenarios` again. Scenarios are deactivated (`isActive = false`), never deleted: `TutorSession.scenarioId` is `RESTRICT`. Starter list (team decision 2026-10-11), one row **per target language** (14 rows): `cafe-order` (Beginner), `asking-directions` (Beginner), `meeting-new-friend` (Beginner), `weekend-plans` (Beginner), `shopping` (Intermediate), `campus-small-talk` (Intermediate), `job-interview` (Advanced). Slugs get a language suffix to stay unique (e.g. `cafe-order-ko`, `cafe-order-en`). Dr. Kim reviews the Korean prompts.

### `TutorSession` — one practice session
| Column | Type | Notes |
|---|---|---|
| id | INT PK | |
| userId | INT FK → useraccount, CASCADE | Owner. All access checks use this. |
| scenarioId | INT FK → TutorScenario, nullable | `NULL` = free conversation |
| targetLanguage, proficiencyLevel | VARCHAR | **Copied** from `UserProfile` at session start |
| status | ENUM `active`,`completed`,`abandoned` | |
| messageCount, xpEarned | INT | Cached; updated in the same transaction as message insert |
| summary | TEXT | AI end-of-session recap (JSON text, research/tutor-scenarios.md section 5; written by `POST /api/tutor/sessions/:id/end`, task 031) |
| contextSummary | TEXT nullable | Running summary of turns older than the last 12 (G4, task 026 D4). Written by the model when the window is full; **internal, never sent to the browser** |
| saveHistory | BOOL default true | If false, delete the session's `TutorMessage` rows when it ends; keep the counts |
| voiceEnabled | BOOL | TTS replies on/off |
| startedAt, endedAt | DATETIME | |

### `TutorMessage` — one turn
| Column | Type | Notes |
|---|---|---|
| id | INT PK | |
| sessionId | INT FK → TutorSession, CASCADE | |
| role | ENUM `user`,`assistant` | |
| inputMode | ENUM `text`,`voice` | Learner messages only |
| content | TEXT | Typed text or browser STT transcript |
| speechDurationMs | INT nullable | Voice input only. **No audio is stored.** |
| correctedText | TEXT nullable | `NULL` if no mistakes |
| feedback | JSON | `[{ type, original, suggestion, note }]`. `type` ∈ `grammar`,`vocabulary`,`spelling` (team decision 2026-10-11) |
| tokenCount | INT | Gemini tokens used. Feeds per-user daily limits. |

### `TutorVocabulary`
| Column | Type | Notes |
|---|---|---|
| id | INT PK | |
| userId | INT FK, CASCADE | UK (`userId`, `term`, `language`) |
| sessionId | INT FK → TutorSession, SET NULL | Where first seen |
| term, translation, language | VARCHAR | |
| timesSeen | INT default 1 | Incremented on re-encounter (upsert) |
| mastered | BOOL default false | Set when learner uses the term correctly |
| lastSeenAt | DATETIME | |

### `UserDailyActivity` — one row per user per local day
| Column | Type | Notes |
|---|---|---|
| userId | INT PK, FK, CASCADE | Composite PK (`userId`, `activityDate`) |
| activityDate | DATE PK | In the user's `UserProfile.default_time_zone`. UTC if unset. |
| xpEarned, gamesCompleted, tutorMessages, tutorSessions, chatMessages, speakingSeconds, callMinutes, callsCompleted | INT default 0 | Incremented (upsert) when XP is earned, a game finishes, a tutor message is sent, a chat message is sent, or a call ends. Added beyond DDD Figure 6: `chatMessages` (the Iteration Plan counts chat toward the streak), and `tutorSessions` (1 per tutor session with ≥ 1 learner message) and `callsCompleted` (1 per call/meeting that connected), so the dashboard can count activities per session (task 003, D6) |
| aiOtherCalls, tutorXpEarned | INT default 0 | Added by task 026 (migration 29, D8): AI calls other than tutor messages (tutor session start/end) for the per-user daily limit, and today's tutor XP for the 100-a-day cap. Neither counts as practice for streaks or trends |
| journalChecks, journalEntries | INT UNSIGNED default 0 | Migration `36add-journal-counters-to-UserDailyActivity.cjs` (task 060; [features/writing-journal.md](features/writing-journal.md)). `journalChecks`: successful journal checks today, for the 3-a-day limit; not practice. `journalEntries`: 1 on the day's first successful check; **counts as practice** for the streak and trends, and is the once-a-day guard for journal XP (task 059, J2) |

### `ActivityEvent` — dashboard feed
| Column | Type | Notes |
|---|---|---|
| id | INT PK | |
| recipientId | INT FK, CASCADE | The only user who can see the event |
| actorId | INT FK, nullable, SET NULL | `NULL` for system events (badges) |
| eventType | ENUM | `message`,`postcard`,`friend_request`,`challenge`,`team_invite`,`badge_earned`,`meeting`,`quest_completed` |
| entityType, entityId | VARCHAR, INT | **Polymorphic, not a DB FK** (deliberate) |
| previewText | VARCHAR(120) | Truncate server-side |
| isRead | BOOL default false | |

### `RecommendationDismissal` — dashboard "not now" (Iteration Plan Feature 3 US2 AC4; not in DDD Figure 6)
| Column | Type | Notes |
|---|---|---|
| userId | INT PK, FK → useraccount, CASCADE | Composite PK (`userId`, `recKey`) |
| recKey | VARCHAR(100) PK | e.g. `say-hi:31`, `badge:7` |
| dismissedUntil | DATETIME | Card is hidden until this time (now + 24 h). Upsert on repeat dismissals |

### `MeetingCallActivity` — scheduled-call dedupe (task 030, not in DDD Figure 6)
| Column | Type | Notes |
|---|---|---|
| userId | INT PK, FK → useraccount, CASCADE | Composite PK (`userId`, `meetingId`, `activityDate`) |
| meetingId | INT PK | `MeetingModel.id`. No FK (meetings are deleted by field values) |
| activityDate | DATE PK | The user's local date. A row means that call already counted in `UserDailyActivity.callsCompleted`. Migration `33create-MeetingCallActivity.cjs` |

### `JournalEntry` — one Writing Journal entry per user per local day (task 060, not in the DDD)
| Column | Type | Notes |
|---|---|---|
| id | INT PK | |
| userId | INT FK → useraccount, CASCADE | UK (`userId`, `entryDate`): one entry per local day. The same index serves the history list (`ORDER BY entryDate DESC`, backward scan), so there is no second index (task 060, D1) |
| entryDate | DATE | The user's local date (`localDate.js`, `default_time_zone`, UTC if unset) |
| targetLanguage | VARCHAR(20) | `English` / `Korean`, copied from the profile at first save |
| content | TEXT | ≤ 1000 chars (validated in the API) |
| checkedContent | TEXT NULL | `content` at the last successful check. `feedbackStale = content !== checkedContent`. Never returned by the API |
| correctedText | TEXT NULL | `null` = no changes needed, or never checked |
| feedback | JSON NULL | `JournalFeedbackItem[]`, ≤ 5 |
| overallComment | TEXT NULL | In the native language |
| checkCount | TINYINT UNSIGNED default 0 | Successful checks of this entry |
| checkedAt | DATETIME NULL | |
| xpAwarded | BOOL default false | This entry's check earned the day's journal XP. The guard itself is `UserDailyActivity.journalEntries` (task 059, J2) |
| tokenCount | INT NULL | Last check, for quota measurement. Never returned by the API |
| model | VARCHAR(64) NULL | Never returned by the API |
| createdAt, updatedAt | DATETIME | |

Migration `35create-JournalEntry.cjs` (task 060). Deleting an entry doesn't change `UserDailyActivity` (task 059, J1).

### New column on an existing table

| Table.column | Type | Notes |
|---|---|---|
| `UserProfile.preferred_partner_gender` | VARCHAR(32), nullable | Migration `32add-preferred-partner-gender-to-UserProfile.cjs` (task 027). `NULL` = no preference; otherwise one of `genderOptions` in `config/profile-matching.json`. Used as a minor matching score factor, never a filter (features/matching.md). **Private:** only the owner sees it (security.md) |

Index suggestions: `ActivityEvent(recipientId, createdAt)`, `TutorSession(userId, status)`, `TutorMessage(sessionId, id)`.

## Planned clean-up of existing schema (DDD Table 6)

Do these only as their own tasks, never on the side of a feature:

| Item | Plan |
|---|---|
| `UserProfile.friends_list` (legacy JSON) | Drop in a migration |
| `FriendsModel.status` overlaps `FriendRequest.status` | `FriendRequest` is the source of truth; drop the column once no code reads it |
| `ChatModel.senderId/receiverId` stored as text | Migrate to INT and add FKs |
| App-only FKs (FriendRequest, FriendsModel, ChatModel, PostcardModel, VideoCallInvite, Challenge, Team.ownerID, TeamInvite, TeamMatch, AIChats) | Add `FOREIGN KEY … ON DELETE CASCADE` |
| `schema.mysql.sql` missing PostcardModel, PostcardRecentMediaModel, VideoCallInvite, TeamMatch | Add them |
