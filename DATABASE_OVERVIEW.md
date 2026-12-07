# LangMatch — Database Overview

**Database:** MySQL 8, `languageexchangematchmaker` (utf8mb4) · **40 tables** · **Last updated:** December 7, 2026

This is a map of what is stored where. For column types, constraints and the rules for changing the schema, see:

- [docs/data-model.md](docs/data-model.md): rules and notes per table
- [GG/Backend/database/schema.mysql.sql](GG/Backend/database/schema.mysql.sql): SQL schema (see [Known gaps](#known-gaps))
- [GG/Backend/src/models/](GG/Backend/src/models/): Sequelize models

---

## Feature → tables

| Website feature | Tables |
|---|---|
| Login, register, sessions | `useraccount`, `Session` |
| Profile and interests | `useraccount`, `UserProfile`, `Interest`, `UserInterest` |
| Find friends / matching | `UserProfile`, `UserAvailability`, `UserInterest`, `Interest` |
| Friends | `FriendRequest`, `FriendsModel` (legacy) |
| Chat with friends | `ChatModel`, `MessageModel` |
| Postcards | `PostcardModel`, `PostcardRecentMediaModel` |
| Video calls and transcripts | `VideoCallInvite`, `Transcripts`, `TranscriptUsers` |
| Scheduler / meetings | `MeetingModel`, `UserAvailability`, `MeetingCallActivity` |
| Ratings and pronunciation feedback | `UserRatings`, `PronunciationRatings` |
| Games and 1v1 challenges | `GameSession`, `Challenge` |
| Badges and quests | `Badge`, `UserBadge`, `Quest`, `UserQuestProgress`, `TeamQuestProgress` |
| Teams | `Team`, `TeamMember`, `TeamInvite`, `TeamMatch` |
| Home dashboard | `UserDailyActivity`, `ActivityEvent`, `RecommendationDismissal` |
| AI Tutor (text and voice) | `TutorScenario`, `TutorSession`, `TutorMessage`, `TutorVocabulary` |
| Writing Journal | `JournalEntry` |
| AI Assistant | `AIChats` |
| Translations | `UserTranslations` |

---

## Tables and columns

Most tables also have `createdAt` and `updatedAt`, which are left out here.

### Accounts and profiles

| Table | Columns |
|---|---|
| `useraccount` | `id`, `email`, `password` (bcrypt hash), `firstName`, `lastName`, `loggedIn`, `xp`, `level`, `gameStats`, `profileImage` |
| `UserProfile` | `id` (= `useraccount.id`), `native_language`, `target_language`, `target_language_proficiency`, `age`, `gender`, `profession`, `mbti`, `zodiac`, `default_time_zone`, `rating`, `learning_goal`, `bio`, `communication_style`, `commitment_level`, `preferred_partner_gender` (private), `visibility` |
| `Session` | `sid`, `userId`, `expires`, `data` |
| `Interest` | `id`, `interest_name` |
| `UserInterest` | `user_id`, `interest_id` |
| `UserAvailability` | `id`, `user_id`, `day_of_week`, `start_time`, `end_time` |
| `UserRatings` | `id`, `userId`, `rating` |
| `PronunciationRatings` | `id`, `userId`, `rating`, `time` |
| `UserTranslations` | `en`, `ko` |

### Social, calls and meetings

| Table | Columns |
|---|---|
| `FriendRequest` | `id`, `requesterId`, `recipientId`, `pairUser1Id`, `pairUser2Id`, `status`, `respondedAt`, `lastActionBy`, `blockedUntil` |
| `FriendsModel` | `id`, `user1_ID`, `user2_ID`, `status`, `requester_id` |
| `ChatModel` | `id`, `senderId`, `receiverId`, `aiAccessAllowed` |
| `MessageModel` | `id`, `chatId`, `senderId`, `text` |
| `PostcardModel` | `id`, `senderId`, `receiverId`, `message`, `backgroundRef`, `stickerRefs`, `sentAt`, `readAt`, `imageUrls`, `imagePlacement` |
| `PostcardRecentMediaModel` | `id`, `userId`, `assetType`, `assetRef`, `lastUsedAt` |
| `VideoCallInvite` | `id`, `callerId`, `calleeId`, `channelId`, `status`, `respondedAt` |
| `Transcripts` | `id`, `sessionId`, `transcript`, `aiAccess` |
| `TranscriptUsers` | `id`, `transcriptId`, `userAccountId` |
| `MeetingModel` | `id`, `user1_id`, `user2_id`, `day_of_week`, `start_time`, `end_time`, `topic`, `zoom_link`, `created_at`, `updated_at` |
| `MeetingCallActivity` | `userId`, `meetingId`, `activityDate` |

### Games, quests and teams

| Table | Columns |
|---|---|
| `GameSession` | `id`, `userId`, `gameType`, `difficulty`, `score`, `correct`, `total`, `xpEarned`, `status`, `challengeId`, `completedAt` |
| `Challenge` | `id`, `challengerId`, `challengedId`, `gameType`, `difficulty`, `status`, `challengerScore`, `challengedScore`, `winnerId`, `completedAt` |
| `Badge` | `id`, `name`, `description`, `icon`, `category`, `tier`, `criteriaType`, `criteriaValue`, `isActive` |
| `UserBadge` | `id`, `userId`, `badgeId`, `earnedAt` |
| `Quest` | `id`, `title`, `description`, `type`, `gameType`, `goal`, `xpReward`, `resetType`, `isActive` |
| `UserQuestProgress` | `id`, `userId`, `questId`, `progress`, `completed`, `completedAt`, `lastResetAt` |
| `TeamQuestProgress` | `id`, `teamId`, `questId`, `progress`, `completed`, `completedAt`, `lastResetAt` |
| `Team` | `id`, `name`, `logo`, `inviteCode`, `totalXP`, `ownerID`, `teamImage` |
| `TeamMember` | `id`, `teamId`, `userId`, `role` |
| `TeamInvite` | `id`, `teamId`, `inviterId`, `inviteeId`, `status` |
| `TeamMatch` | `id`, `teamAId`, `teamBId`, `status`, `startedAt`, `endedAt` |

### Home dashboard

| Table | Columns |
|---|---|
| `UserDailyActivity` | `userId`, `activityDate`, `xpEarned`, `gamesCompleted`, `tutorMessages`, `tutorSessions`, `chatMessages`, `speakingSeconds`, `callMinutes`, `callsCompleted`, `aiOtherCalls`, `tutorXpEarned`, `journalChecks`, `journalEntries` |
| `ActivityEvent` | `id`, `recipientId`, `actorId`, `eventType`, `entityType`, `entityId`, `previewText`, `isRead` |
| `RecommendationDismissal` | `userId`, `recKey`, `dismissedUntil` |

### AI Tutor, Writing Journal and AI Assistant

| Table | Columns |
|---|---|
| `TutorScenario` | `id`, `slug`, `title_en`, `title_ko`, `description_en`, `description_ko`, `targetLanguage`, `difficulty`, `systemPrompt` (never sent to the browser), `isActive` |
| `TutorSession` | `id`, `userId`, `scenarioId`, `targetLanguage`, `proficiencyLevel`, `status`, `messageCount`, `xpEarned`, `summary`, `contextSummary`, `saveHistory`, `voiceEnabled`, `startedAt`, `endedAt` |
| `TutorMessage` | `id`, `sessionId`, `role`, `inputMode`, `content`, `speechDurationMs`, `correctedText`, `feedback`, `tokenCount` |
| `TutorVocabulary` | `id`, `userId`, `sessionId`, `term`, `translation`, `language`, `timesSeen`, `mastered`, `lastSeenAt` |
| `JournalEntry` | `id`, `userId`, `entryDate`, `targetLanguage`, `content`, `checkedContent`, `correctedText`, `feedback`, `overallComment`, `checkCount`, `checkedAt`, `xpAwarded`, `tokenCount`, `model` |
| `AIChats` | `id`, `userId`, `conversation` |

No tutor audio is stored; speech is handled in the browser.

---

## Known gaps

`schema.mysql.sql` does not fully match the models:

- Missing tables: `PostcardModel`, `PostcardRecentMediaModel`, `VideoCallInvite`, `TeamMatch` (created by `sequelize.sync()` at server startup)
- Missing columns: `MeetingModel.topic`, `MeetingModel.zoom_link` (added by migration 23)
- Missing key: unique (`userId`, `questId`) on `UserQuestProgress` (added by migration 18)
- Extra column: `UserProfile.friends_list` (legacy, not in the model)

---

## Setup and viewing

To set up a local database, follow [docs/development.md](docs/development.md) → "First-time setup".

```bash
mysql -u root languageexchangematchmaker -e "SHOW TABLES;"
mysql -u root languageexchangematchmaker -e "DESCRIBE TutorSession;"
```

`bash scripts/view-database.sh` prints the rows of the original (v5) tables. It does not include the newer dashboard, tutor or journal tables.

For a GUI client (MySQL Workbench, VS Code): host `localhost`, port `3306`, user `root`, empty password (local development only).
