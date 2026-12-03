-- Language Exchange Matchmaker — MySQL / MariaDB schema
-- Import in Plesk: create a database in the panel, open phpMyAdmin → Import.
-- If the database already exists and is not named `languageexchangematchmaker`,
-- remove or edit the CREATE DATABASE / USE lines below.
-- Or: mysql -u USER -p DB_NAME < schema.mysql.sql
--
-- After import, set DB_NAME / DB_USER / DB_PASSWORD in Node app environment.
-- The app also runs sequelize.sync({ alter: true }) on startup to align minor drift.
--
-- Charset: utf8mb4 for full Unicode (Korean, emoji).

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `languageexchangematchmaker`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE `languageexchangematchmaker`;

-- ---------------------------------------------------------------------------
-- Core users
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `useraccount`;
CREATE TABLE `useraccount` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(255) DEFAULT NULL,
  `password` VARCHAR(255) DEFAULT NULL,
  `firstName` VARCHAR(255) DEFAULT NULL,
  `lastName` VARCHAR(255) DEFAULT NULL,
  `loggedIn` TINYINT(1) NOT NULL DEFAULT 0,
  `xp` INT NOT NULL DEFAULT 0,
  `level` INT NOT NULL DEFAULT 1,
  `gameStats` TEXT DEFAULT NULL,
  `profileImage` VARCHAR(1024) DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `useraccount_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `UserProfile`;
CREATE TABLE `UserProfile` (
  `id` INT NOT NULL,
  `native_language` VARCHAR(255) DEFAULT NULL,
  `target_language` VARCHAR(255) DEFAULT NULL,
  `target_language_proficiency` VARCHAR(255) DEFAULT NULL,
  `age` INT DEFAULT NULL,
  `gender` VARCHAR(255) DEFAULT NULL,
  `profession` VARCHAR(255) DEFAULT NULL,
  `mbti` VARCHAR(255) DEFAULT NULL,
  `zodiac` VARCHAR(255) DEFAULT NULL,
  `default_time_zone` VARCHAR(255) NOT NULL DEFAULT 'UTC',
  `rating` INT DEFAULT NULL,
  `learning_goal` VARCHAR(255) DEFAULT NULL,
  `bio` TEXT DEFAULT NULL,
  `communication_style` VARCHAR(255) DEFAULT NULL,
  `commitment_level` INT DEFAULT 3,
  `preferred_partner_gender` VARCHAR(32) DEFAULT NULL,
  `visibility` VARCHAR(255) DEFAULT NULL,
  `friends_list` JSON DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `UserProfile_id_useraccount_fk`
    FOREIGN KEY (`id`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Login sessions (express-session store; migration 24create-Session)
DROP TABLE IF EXISTS `Session`;
CREATE TABLE `Session` (
  `sid` VARCHAR(36) NOT NULL,
  `userId` INT DEFAULT NULL,
  `expires` DATETIME DEFAULT NULL,
  `data` TEXT,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`sid`),
  KEY `Session_user` (`userId`),
  KEY `Session_expires` (`expires`),
  CONSTRAINT `Session_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Interests
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `Interest`;
CREATE TABLE `Interest` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `interest_name` VARCHAR(255) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Interest_interest_name_unique` (`interest_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `UserInterest`;
CREATE TABLE `UserInterest` (
  `user_id` INT NOT NULL,
  `interest_id` INT NOT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`user_id`, `interest_id`),
  KEY `UserInterest_interest_id` (`interest_id`),
  CONSTRAINT `UserInterest_user_fk`
    FOREIGN KEY (`user_id`) REFERENCES `UserProfile` (`id`) ON DELETE CASCADE,
  CONSTRAINT `UserInterest_interest_fk`
    FOREIGN KEY (`interest_id`) REFERENCES `Interest` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Availability & meetings
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `UserAvailability`;
CREATE TABLE `UserAvailability` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `day_of_week` VARCHAR(32) NOT NULL,
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `UserAvailability_user_id` (`user_id`),
  CONSTRAINT `UserAvailability_user_fk`
    FOREIGN KEY (`user_id`) REFERENCES `UserProfile` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `MeetingModel`;
CREATE TABLE `MeetingModel` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user1_id` INT NOT NULL,
  `user2_id` INT NOT NULL,
  `day_of_week` VARCHAR(64) NOT NULL,
  `start_time` TIME NOT NULL,
  `end_time` TIME NOT NULL,
  `created_at` DATETIME NOT NULL,
  `updated_at` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `meeting_slot_unique` (`user1_id`,`user2_id`,`day_of_week`,`start_time`,`end_time`),
  KEY `MeetingModel_user2` (`user2_id`),
  CONSTRAINT `MeetingModel_user1_fk`
    FOREIGN KEY (`user1_id`) REFERENCES `UserProfile` (`id`) ON DELETE CASCADE,
  CONSTRAINT `MeetingModel_user2_fk`
    FOREIGN KEY (`user2_id`) REFERENCES `UserProfile` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Chats & messages (IDs as INT to match UserAccount)
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `MessageModel`;
DROP TABLE IF EXISTS `ChatModel`;

CREATE TABLE `ChatModel` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `senderId` VARCHAR(255) NOT NULL,
  `receiverId` VARCHAR(255) NOT NULL,
  `aiAccessAllowed` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ChatModel_sender` (`senderId`),
  KEY `ChatModel_receiver` (`receiverId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `MessageModel` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `chatId` INT NOT NULL,
  `senderId` INT NOT NULL,
  `text` TEXT,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `MessageModel_chatId` (`chatId`),
  KEY `MessageModel_senderId` (`senderId`),
  CONSTRAINT `MessageModel_chat_fk`
    FOREIGN KEY (`chatId`) REFERENCES `ChatModel` (`id`) ON DELETE CASCADE,
  CONSTRAINT `MessageModel_sender_fk`
    FOREIGN KEY (`senderId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Friends (legacy + structured)
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `FriendsModel`;
CREATE TABLE `FriendsModel` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user1_ID` INT NOT NULL,
  `user2_ID` INT NOT NULL,
  `status` ENUM('pending','accepted') NOT NULL DEFAULT 'accepted',
  `requester_id` INT DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `FriendsModel_pair` (`user1_ID`,`user2_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `FriendRequest`;
CREATE TABLE `FriendRequest` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `requesterId` INT NOT NULL,
  `recipientId` INT NOT NULL,
  `pairUser1Id` INT NOT NULL,
  `pairUser2Id` INT NOT NULL,
  `status` ENUM('pending','accepted','rejected','cancelled','removed') NOT NULL DEFAULT 'pending',
  `respondedAt` DATETIME DEFAULT NULL,
  `lastActionBy` INT DEFAULT NULL,
  `blockedUntil` DATETIME DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `FriendRequest_pair` (`pairUser1Id`,`pairUser2Id`),
  KEY `FriendRequest_requester` (`requesterId`),
  KEY `FriendRequest_recipient` (`recipientId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Ratings & translations
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `UserRatings`;
CREATE TABLE `UserRatings` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `rating` INT NOT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `UserRatings_userId` (`userId`),
  CONSTRAINT `UserRatings_profile_fk`
    FOREIGN KEY (`userId`) REFERENCES `UserProfile` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `PronunciationRatings`;
CREATE TABLE `PronunciationRatings` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `rating` INT NOT NULL,
  `time` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `PronunciationRatings_user` (`userId`),
  CONSTRAINT `PronunciationRatings_profile_fk`
    FOREIGN KEY (`userId`) REFERENCES `UserProfile` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `UserTranslations`;
CREATE TABLE `UserTranslations` (
  `en` VARCHAR(512) NOT NULL,
  `ko` VARCHAR(512) DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`en`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- AI assistant chats
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `AIChats`;
CREATE TABLE `AIChats` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `conversation` TEXT NOT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `AIChats_userId` (`userId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Transcripts
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `TranscriptUsers`;
DROP TABLE IF EXISTS `Transcripts`;

CREATE TABLE `Transcripts` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `sessionId` VARCHAR(255) NOT NULL,
  `transcript` TEXT NOT NULL,
  `aiAccess` TINYINT(1) NOT NULL DEFAULT 0,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Transcripts_sessionId_unique` (`sessionId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TranscriptUsers` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `transcriptId` INT NOT NULL,
  `userAccountId` INT NOT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_transcript_user` (`transcriptId`,`userAccountId`),
  KEY `TranscriptUsers_user` (`userAccountId`),
  CONSTRAINT `TranscriptUsers_transcript_fk`
    FOREIGN KEY (`transcriptId`) REFERENCES `Transcripts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `TranscriptUsers_account_fk`
    FOREIGN KEY (`userAccountId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `TeamInvite`;
DROP TABLE IF EXISTS `TeamMember`;
DROP TABLE IF EXISTS `Team`;

CREATE TABLE `Team` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) NOT NULL,
  `logo` VARCHAR(255) NOT NULL DEFAULT '🏆',
  `inviteCode` VARCHAR(8) NOT NULL,
  `totalXP` INT NOT NULL DEFAULT 0,
  `ownerID` INT NOT NULL,
  `teamImage` VARCHAR(1024) DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Team_name_unique` (`name`),
  UNIQUE KEY `Team_inviteCode_unique` (`inviteCode`),
  KEY `Team_owner` (`ownerID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TeamMember` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `teamId` INT NOT NULL,
  `userId` INT NOT NULL,
  `role` ENUM('owner','member') NOT NULL DEFAULT 'member',
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `TeamMember_team_user` (`teamId`,`userId`),
  KEY `TeamMember_userId` (`userId`),
  CONSTRAINT `TeamMember_team_fk`
    FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE CASCADE,
  CONSTRAINT `TeamMember_user_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TeamInvite` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `teamId` INT NOT NULL,
  `inviterId` INT NOT NULL,
  `inviteeId` INT NOT NULL,
  `status` ENUM('pending','accepted','declined') NOT NULL DEFAULT 'pending',
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `TeamInvite_team` (`teamId`),
  KEY `TeamInvite_inviter` (`inviterId`),
  KEY `TeamInvite_invitee` (`inviteeId`),
  CONSTRAINT `TeamInvite_team_fk`
    FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Quests & badges
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `UserQuestProgress`;
DROP TABLE IF EXISTS `TeamQuestProgress`;
DROP TABLE IF EXISTS `UserBadge`;
DROP TABLE IF EXISTS `Quest`;
DROP TABLE IF EXISTS `Badge`;

CREATE TABLE `Quest` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `title` VARCHAR(255) NOT NULL,
  `description` VARCHAR(1024) NOT NULL,
  `type` ENUM('individual','team') NOT NULL DEFAULT 'individual',
  `gameType` VARCHAR(255) DEFAULT NULL,
  `goal` INT NOT NULL DEFAULT 1,
  `xpReward` INT NOT NULL DEFAULT 50,
  `resetType` ENUM('daily','weekly','permanent') NOT NULL DEFAULT 'permanent',
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `UserQuestProgress` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `questId` INT NOT NULL,
  `progress` INT NOT NULL DEFAULT 0,
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completedAt` DATETIME DEFAULT NULL,
  `lastResetAt` DATETIME DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `UQP_user` (`userId`),
  KEY `UQP_quest` (`questId`),
  CONSTRAINT `UQP_user_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE,
  CONSTRAINT `UQP_quest_fk`
    FOREIGN KEY (`questId`) REFERENCES `Quest` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TeamQuestProgress` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `teamId` INT NOT NULL,
  `questId` INT NOT NULL,
  `progress` INT NOT NULL DEFAULT 0,
  `completed` TINYINT(1) NOT NULL DEFAULT 0,
  `completedAt` DATETIME DEFAULT NULL,
  `lastResetAt` DATETIME DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `TQP_team` (`teamId`),
  KEY `TQP_quest` (`questId`),
  CONSTRAINT `TQP_team_fk`
    FOREIGN KEY (`teamId`) REFERENCES `Team` (`id`) ON DELETE CASCADE,
  CONSTRAINT `TQP_quest_fk`
    FOREIGN KEY (`questId`) REFERENCES `Quest` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `Badge` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) NOT NULL,
  `description` VARCHAR(1024) NOT NULL,
  `icon` VARCHAR(64) NOT NULL DEFAULT '🏅',
  `category` ENUM('games','social','learning','streak','level') NOT NULL DEFAULT 'games',
  `tier` ENUM('bronze','silver','gold','platinum') NOT NULL DEFAULT 'bronze',
  `criteriaType` VARCHAR(255) NOT NULL,
  `criteriaValue` INT NOT NULL DEFAULT 1,
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `Badge_name_unique` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `UserBadge` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `badgeId` INT NOT NULL,
  `earnedAt` DATETIME NOT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `UserBadge_user_badge` (`userId`,`badgeId`),
  KEY `UserBadge_badge` (`badgeId`),
  CONSTRAINT `UserBadge_user_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE,
  CONSTRAINT `UserBadge_badge_fk`
    FOREIGN KEY (`badgeId`) REFERENCES `Badge` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Challenges & game sessions
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `GameSession`;
DROP TABLE IF EXISTS `Challenge`;

CREATE TABLE `Challenge` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `challengerId` INT NOT NULL,
  `challengedId` INT NOT NULL,
  `gameType` VARCHAR(255) NOT NULL,
  `difficulty` VARCHAR(255) NOT NULL DEFAULT 'Beginner',
  `status` ENUM('pending','accepted','in_progress','completed','declined','expired') NOT NULL DEFAULT 'pending',
  `challengerScore` INT DEFAULT NULL,
  `challengedScore` INT DEFAULT NULL,
  `winnerId` INT DEFAULT NULL,
  `completedAt` DATETIME DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `Challenge_challenger` (`challengerId`),
  KEY `Challenge_challenged` (`challengedId`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `GameSession` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `gameType` VARCHAR(255) NOT NULL,
  `difficulty` VARCHAR(255) NOT NULL DEFAULT 'Beginner',
  `score` INT DEFAULT NULL,
  `correct` INT DEFAULT NULL,
  `total` INT DEFAULT NULL,
  `xpEarned` INT NOT NULL DEFAULT 0,
  `status` ENUM('in_progress','completed','abandoned') NOT NULL DEFAULT 'in_progress',
  `challengeId` INT DEFAULT NULL,
  `completedAt` DATETIME DEFAULT NULL,
  `createdAt` DATETIME NOT NULL,
  `updatedAt` DATETIME NOT NULL,
  PRIMARY KEY (`id`),
  KEY `GameSession_user` (`userId`),
  KEY `GameSession_challenge` (`challengeId`),
  CONSTRAINT `GameSession_user_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE,
  CONSTRAINT `GameSession_challenge_fk`
    FOREIGN KEY (`challengeId`) REFERENCES `Challenge` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Dashboard (migration 25create-UserDailyActivity)
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `UserDailyActivity`;
CREATE TABLE `UserDailyActivity` (
  `userId` INT NOT NULL,
  `activityDate` DATE NOT NULL,
  `xpEarned` INT NOT NULL DEFAULT 0,
  `gamesCompleted` INT NOT NULL DEFAULT 0,
  `tutorMessages` INT NOT NULL DEFAULT 0,
  `tutorSessions` INT NOT NULL DEFAULT 0,
  `chatMessages` INT NOT NULL DEFAULT 0,
  `speakingSeconds` INT NOT NULL DEFAULT 0,
  `callMinutes` INT NOT NULL DEFAULT 0,
  `callsCompleted` INT NOT NULL DEFAULT 0,
  `aiOtherCalls` INT NOT NULL DEFAULT 0,   -- migration 29: AI Tutor start/end calls (per-user limit)
  `tutorXpEarned` INT NOT NULL DEFAULT 0,  -- migration 29: tutor XP today (daily cap)
  `journalChecks` INT UNSIGNED NOT NULL DEFAULT 0,   -- migration 36: journal checks today (daily limit)
  `journalEntries` INT UNSIGNED NOT NULL DEFAULT 0,  -- migration 36: first journal check today (practice, XP guard)
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`userId`, `activityDate`),
  CONSTRAINT `UserDailyActivity_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Writing Journal: one entry per user per local day (migration 35create-JournalEntry).
-- The unique key also serves the history list (ORDER BY entryDate DESC).
DROP TABLE IF EXISTS `JournalEntry`;
CREATE TABLE `JournalEntry` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `entryDate` DATE NOT NULL,
  `targetLanguage` VARCHAR(20) NOT NULL,
  `content` TEXT NOT NULL,
  `checkedContent` TEXT DEFAULT NULL,
  `correctedText` TEXT DEFAULT NULL,
  `feedback` JSON DEFAULT NULL,
  `overallComment` TEXT DEFAULT NULL,
  `checkCount` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `checkedAt` DATETIME DEFAULT NULL,
  `xpAwarded` TINYINT(1) NOT NULL DEFAULT 0,
  `tokenCount` INT DEFAULT NULL,
  `model` VARCHAR(64) DEFAULT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `JournalEntry_userId_entryDate` (`userId`, `entryDate`),
  CONSTRAINT `JournalEntry_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Scheduled-call dedupe (migration 33create-MeetingCallActivity)
DROP TABLE IF EXISTS `MeetingCallActivity`;
CREATE TABLE `MeetingCallActivity` (
  `userId` INT NOT NULL,
  `meetingId` INT NOT NULL,
  `activityDate` DATE NOT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`userId`, `meetingId`, `activityDate`),
  CONSTRAINT `MeetingCallActivity_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dashboard recommendation dismissals (migration 26create-RecommendationDismissal)
DROP TABLE IF EXISTS `RecommendationDismissal`;
CREATE TABLE `RecommendationDismissal` (
  `userId` INT NOT NULL,
  `recKey` VARCHAR(100) NOT NULL,
  `dismissedUntil` DATETIME NOT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`userId`, `recKey`),
  CONSTRAINT `RecommendationDismissal_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dashboard activity feed (migration 27create-ActivityEvent). entityType/entityId are polymorphic (no FK).
DROP TABLE IF EXISTS `ActivityEvent`;
CREATE TABLE `ActivityEvent` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `recipientId` INT NOT NULL,
  `actorId` INT NULL,
  `eventType` ENUM('message','postcard','friend_request','challenge','team_invite','badge_earned','meeting','quest_completed') NOT NULL,
  `entityType` VARCHAR(30) NOT NULL,
  `entityId` INT NULL,
  `previewText` VARCHAR(120) NOT NULL DEFAULT '',
  `isRead` TINYINT(1) NOT NULL DEFAULT 0,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `ActivityEvent_recipientId_createdAt` (`recipientId`, `createdAt`),
  CONSTRAINT `ActivityEvent_recipientId_useraccount_fk`
    FOREIGN KEY (`recipientId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ActivityEvent_actorId_useraccount_fk`
    FOREIGN KEY (`actorId`) REFERENCES `useraccount` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- AI Tutor (migration 30create-Tutor-tables). Scenario rows: migration 31seed-TutorScenario.
-- ---------------------------------------------------------------------------

DROP TABLE IF EXISTS `TutorVocabulary`;
DROP TABLE IF EXISTS `TutorMessage`;
DROP TABLE IF EXISTS `TutorSession`;
DROP TABLE IF EXISTS `TutorScenario`;

CREATE TABLE `TutorScenario` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(80) NOT NULL,
  `title_en` VARCHAR(120) NOT NULL,
  `title_ko` VARCHAR(120) NOT NULL,
  `description_en` TEXT NOT NULL,
  `description_ko` TEXT NOT NULL,
  `targetLanguage` VARCHAR(20) NOT NULL,
  `difficulty` VARCHAR(20) NOT NULL,
  `systemPrompt` TEXT NOT NULL,          -- never sent to the browser (security.md)
  `isActive` TINYINT(1) NOT NULL DEFAULT 1,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slug` (`slug`),
  KEY `TutorScenario_targetLanguage_isActive` (`targetLanguage`, `isActive`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TutorSession` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `scenarioId` INT DEFAULT NULL,         -- NULL = free conversation
  `targetLanguage` VARCHAR(20) NOT NULL,
  `proficiencyLevel` VARCHAR(20) NOT NULL,
  `status` ENUM('active','completed','abandoned') NOT NULL DEFAULT 'active',
  `messageCount` INT NOT NULL DEFAULT 0,
  `xpEarned` INT NOT NULL DEFAULT 0,
  `summary` TEXT DEFAULT NULL,           -- end-of-session recap (JSON text)
  `contextSummary` TEXT DEFAULT NULL,    -- running summary of older turns, internal only
  `saveHistory` TINYINT(1) NOT NULL DEFAULT 1,
  `voiceEnabled` TINYINT(1) NOT NULL DEFAULT 0,
  `startedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `endedAt` DATETIME DEFAULT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `TutorSession_userId_status` (`userId`, `status`),
  KEY `scenarioId` (`scenarioId`),
  CONSTRAINT `TutorSession_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `TutorSession_scenarioId_TutorScenario_fk`
    FOREIGN KEY (`scenarioId`) REFERENCES `TutorScenario` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TutorMessage` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `sessionId` INT NOT NULL,
  `role` ENUM('user','assistant') NOT NULL,
  `inputMode` ENUM('text','voice') DEFAULT NULL,
  `content` TEXT NOT NULL,
  `speechDurationMs` INT DEFAULT NULL,   -- voice input only; no audio is stored
  `correctedText` TEXT DEFAULT NULL,
  `feedback` JSON DEFAULT NULL,
  `tokenCount` INT DEFAULT NULL,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `TutorMessage_sessionId_id` (`sessionId`, `id`),
  CONSTRAINT `TutorMessage_sessionId_TutorSession_fk`
    FOREIGN KEY (`sessionId`) REFERENCES `TutorSession` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `TutorVocabulary` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `userId` INT NOT NULL,
  `sessionId` INT DEFAULT NULL,
  `term` VARCHAR(100) NOT NULL,
  `translation` VARCHAR(255) NOT NULL,
  `language` VARCHAR(20) NOT NULL,
  `timesSeen` INT NOT NULL DEFAULT 1,
  `mastered` TINYINT(1) NOT NULL DEFAULT 0,
  `lastSeenAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `createdAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `TutorVocabulary_userId_term_language` (`userId`, `term`, `language`),
  KEY `sessionId` (`sessionId`),
  CONSTRAINT `TutorVocabulary_userId_useraccount_fk`
    FOREIGN KEY (`userId`) REFERENCES `useraccount` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `TutorVocabulary_sessionId_TutorSession_fk`
    FOREIGN KEY (`sessionId`) REFERENCES `TutorSession` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
