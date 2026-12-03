# API and Interfaces

Source: DDD "Data Exchange" (Table 8, API conventions, the Tutor and Dashboard examples).

## Interfaces between components

| From → To | Protocol / format | Notes |
|---|---|---|
| Browser → Express | HTTPS, REST, JSON (UTF-8) | ~150 endpoints. Axios client `GG/Frontend/src/api/http.ts` (`withCredentials: true`; the interceptor returns `response.data`). |
| Browser → Express (uploads) | HTTPS `multipart/form-data` | Images ≤ 5 MB (`/api/upload/*`), recordings `.webm` ≤ 100 MB, AI Assistant voice (memory only) |
| Express → Browser (images) | Static files under `/uploads/...` | No auth today (see security.md) |
| Chat updates | HTTPS polling every 3 s | `Chat.tsx`. Not Socket.io. |
| Express → MySQL | Sequelize / mysql2 over localhost or socket | |
| Express (LLM Gateway) → Gemini | HTTPS, `@google/genai` SDK (`src/Service/llmGateway.js`). The v5 assistant, translator and pronunciation tool still use `@google/generative-ai` until they're migrated | API key server-side only |
| Browser ↔ Web Speech API | Browser-internal | Only resulting **text** is sent to our server |
| Browser → Express → Agora | `POST /api/v1/agora/token` returns a token valid 1 h (`AGORA_TOKEN_EXPIRE_SECONDS`) | Media flows browser↔Agora |

## Route prefixes (current)

| Prefix | Defined in | Contents |
|---|---|---|
| `/api/login`, `/api/logout`, `/api/getUser/:userId` + legacy non-`/api` routes (`/Register`, `/Chat`, …) | `src/route/web.js` | Auth and legacy routes. `getUser`: the owner's account row, or another user's public fields only (security.md, task 077) |
| `/api/v1/*` | `src/route/api.js` | Most features: users, profile, friends, discover, meetings, chats/messages, postcards, AI assistant, translate, agora token |
| `/api/games`, `/api/teams`, `/api/quests`, `/api/badges`, `/api/challenges`, `/api/upload` | `src/route/*Routes.js` | Feature routers |
| `/api/health`, `/api/db-health` | `server.js` | Ops checks (public) |

Note for Plesk: only paths under `/api` and `/uploads` reliably reach Node in production. **All new endpoints go under `/api`.**

## Conventions for new endpoints

- **Identity comes from the session, never from the request.** New endpoints must not accept `userId` in the path, query or body for "who am I". Use `req.user.id` (set by the auth middleware; see `tasks/001-session-auth.md`). A `:userId` path param is only for reading **another** user's public data.
- **Status codes:** 200 OK / 201 Created / 400 invalid input / 401 not logged in / 403 not yours / 404 not found / 429 rate limit / 500 server error.
- **Error body:** `{ "message": "<human readable>", "code": "<MACHINE_CODE>" }`. Codes in use: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`, `RATE_LIMITED`, `AI_UNAVAILABLE`, `SESSION_NOT_ACTIVE` (409, AI Tutor), `PROFILE_INCOMPLETE` (409, Writing Journal: no target language). v5 endpoints return `{ errorCode, message }` with mixed statuses. Don't change them unless a task says to.
- **Validation:** validate bodies with `zod` (already a backend dependency). Return 400 with the field errors in `details`.
- **JSON naming:** camelCase in new endpoints. v5 profile fields stay snake_case (`target_language`, …) because the frontend already depends on them.
- **Times:** ISO-8601 with offset. The server converts to the user's `default_time_zone` where the DDD says so (dashboard meetings, daily activity).

## Changed v5 endpoints — Profile (task 027)

- `GET /api/v1/profile-customization-options`: `data` also has `genderOptions` (`["Male", "Female", "Other"]`, from `config/profile-matching.json`). The frontend builds the preferred-partner-gender dropdown from it and adds "No preference" itself.
- `POST /api/v1/create-profile` and `PUT /api/v1/update-profile` (and the legacy `/CreateProfile`, `/UpdateProfile`) accept an optional `preferred_partner_gender`: one of `genderOptions`, or `null` / `""` / `"No preference"` (stored as `NULL`). Omitted means `NULL` for a new profile and "unchanged" otherwise. Anything else → 400 `{ errorCode: 2, message, validationErrors: ["preferred_partner_gender must be one of the allowed values"] }` (the existing v5 shape of these endpoints).
- The field is **private**: `GET /api/v1/getUserProfile/:userId` returns it only to the owner, and Discover doesn't select it (`src/Service/profilePrivacy.js`).
- `GET /api/v1/getUserProfile/:userId` (task 044, D6KELE-73): the owner gets the whole `UserProfile` row. Anyone else gets only the public fields (`id, native_language, target_language, target_language_proficiency, bio, age, gender, profession, mbti, zodiac`) and **404** `{ message: 'User not found' }` when the profile is hidden (`visibility` other than `Show`; NULL or blank counts as `Show`). A non-numeric id is 400. `GET /api/v1/user-preferences`, `GET /api/getProfile/:userId` and `GET /api/findMatch/...` were removed (no callers; they returned other users' whole profile rows).

## Changed v5 endpoint — Discover (task 028)

`GET /api/v1/discover-users?requesterId=` (`requesterId` must be the session user; same query params as v5: `learningGoal`, `communicationStyle`, `commitmentLevel`, `commitmentFlex`, `search`, `sort=best_match|name`). `search` matches first and last names only (no longer email, task 042). Each row keeps its v5 fields except `email` (never public, security.md; removed in task 042) and adds:

- `score`: 0–100 from the Matchmaking Service (features/matching.md → Implemented);
- `reasons`: `[{ key, params? }]`, strongest first, at least one (keys in matching.md);
- `matchScore`: the same value as `score`. **Deprecated**, kept for compatibility.

Candidates now also exclude pairs in the 24 h re-add cooldown after a removal, and profiles with no native language (task 042). 403 `PROFILE_INCOMPLETE` is unchanged. A 500 returns only `{ message }`, without the raw error text (task 042). The fallback response for DBs without migration 15 (`discoverFallback: true`) is gone.

## New endpoints — AI Tutor

DDD gives the message contract (example in DDD p.29). The other routes were proposed to deliver features/ai-tutor.md and **approved by the team on 2026-10-11**.

| Method & path | Body | Response | Errors |
|---|---|---|---|
| `GET /api/tutor/scenarios` | — | `[{ id, slug, titleEn, titleKo, descriptionEn, descriptionKo, targetLanguage, difficulty }]` filtered to `isActive` and the caller's target language, Beginner → Advanced. `[]` if the profile has no target language. **No `systemPrompt`.** | 401 |
| `POST /api/tutor/sessions` | `{ scenarioId: number \| null, voiceEnabled?: boolean, saveHistory?: boolean }` | 201 `{ session, openingMessage }`. If the opening-line AI call fails, no session is created | 400 (incl. profile without target language or level), 401, 404 scenario (unknown, inactive or another target language), 429, 503 |
| `GET /api/tutor/sessions` | — | `session[]`: the caller's sessions, newest first. `?limit` (default 20, max 50) and `?before=<session id>` for the next page | 401 |
| `GET /api/tutor/sessions/:id` | — | `{ session, messages[] }` | 401, 403, 404 |
| `POST /api/tutor/sessions/:id/messages` | `{ content: string (1..1000), inputMode: "text"\|"voice", speechDurationMs?: number }` | `{ userMessage, reply, newVocabulary[], xpEarned }` (DDD example): `userMessage` and `reply` are message objects, `newVocabulary` is `[{ term, translation }]`, `xpEarned` is this turn's XP | 400, 401, 403, 404, 409 `SESSION_NOT_ACTIVE`, 429, 503 `AI_UNAVAILABLE` |
| `PATCH /api/tutor/sessions/:id` | `{ voiceEnabled?, saveHistory? }` (at least one; no other fields) | `{ session }` | 400, 401, 403, 404 |
| `POST /api/tutor/sessions/:id/end` | — | `{ session, levelBefore?, levelAfter? }`. `session` incl. `summary`, `xpEarned` (with the session bonus). A completed session also returns `levelBefore` (the account level without this session's XP, messages and bonus) and `levelAfter` (the level now), so the summary can show a level-up banner (task 072); an abandoned one returns neither. A session with no learner messages becomes `abandoned` with `summary: null`. Only a session with corrections makes an AI call. If that call can't run (the daily "other" limit, or the AI is busy or down), the session still ends: the recap has `commonMistakes: []` and the fixed tip (task 031, PR #38 review) | 401, 403, 404, 409 `SESSION_NOT_ACTIVE` |
| `DELETE /api/tutor/sessions/:id` | — | 204. Messages are deleted with the session; vocabulary is kept | 401, 403, 404 |
| `GET /api/tutor/vocabulary` | `?mastered=true\|false` (any other value means no filter) | `[{ term, translation, language, timesSeen, mastered, lastSeenAt }]`: the caller's words, most recently seen first | 401 |

**Objects** (task 026, D11). None of them ever contains `systemPrompt`, `contextSummary`, `tokenCount` or `userId`.

- `session`: `{ id, scenario: { id, slug, titleEn, titleKo } | null, targetLanguage, proficiencyLevel, status: "active"|"completed"|"abandoned", messageCount, xpEarned, saveHistory, voiceEnabled, summary: object | null, startedAt, endedAt }`. `messageCount` counts learner messages. `summary` is the recap JSON from `/end` (research/tutor-scenarios.md section 5).
- message: `{ id, role: "user"|"assistant", inputMode: "text"|"voice"|null, content, correctedText: string | null, feedback: [{ type, original, suggestion, note }], createdAt }`. `inputMode`, `correctedText` and `feedback` are set on learner messages only.
- 429 from the learner's own daily limit: `{ code: "RATE_LIMITED", message, retryAfterSeconds, scope: "user" }`, plus a `Retry-After` header. The same body with `scope: "service"` comes from the LLM Gateway (see "AI rate limiting").

## New endpoints — Writing Journal

Contract for [features/writing-journal.md](features/writing-journal.md) (task 059, D6KELE-98; built in task 062). Not in the DDD. Mounted at `/api/journal`, behind `requireAuth` and the origin check. Identity is `req.user.id` only; any `userId` in a request is ignored. camelCase JSON.

| Method & path | Body | 200 response | Errors |
|---|---|---|---|
| `GET /api/journal/today` | — | `{ date: 'YYYY-MM-DD', entry: JournalEntry \| null, checksRemaining: number }` | 401 |
| `PUT /api/journal/today` | `{ content: string }` (1–1000 chars after trimming) | `{ entry }`. Saves a draft; no AI call | 400 `VALIDATION_ERROR`, 401, 409 `PROFILE_INCOMPLETE` (creating today's entry with no target language; task 062 P1) |
| `POST /api/journal/today/check` | `{ content?: string }` (if given: save it, then check) | `{ entry, checksRemaining, xpAwarded: number }` (`xpAwarded` = XP from this check, 0 after the day's first) | 400, 401, 404 `NOT_FOUND` (no entry today), 409 `PROFILE_INCOMPLETE` (no target language; a missing level is checked as Beginner, task 062 P1), 429 `RATE_LIMITED` (`scope: "user"` or `"service"`), 503 `AI_UNAVAILABLE` |
| `GET /api/journal/entries?before=YYYY-MM-DD&limit=20` | — | `{ entries: JournalEntrySummary[], nextBefore: string \| null }`: newest first, today's included. `limit` ≤ 50; `before` is exclusive | 400, 401 |
| `GET /api/journal/entries/:id` | — | `{ entry }` | 401, 403 `FORBIDDEN`, 404 |
| `DELETE /api/journal/entries/:id` | — | 204. Any of the owner's entries, today's included. The streak and XP stay (J1) | 401, 403, 404 |

**Objects.** None of them ever contains `userId`, `checkedContent`, `tokenCount` or `model`.

```ts
type JournalFeedbackItem = { type: 'grammar' | 'vocabulary' | 'spelling'; original: string; suggestion: string; note: string };

type JournalEntry = {
  id: number;
  entryDate: string;                     // the user's local date, YYYY-MM-DD
  targetLanguage: 'English' | 'Korean';
  content: string;
  correctedText: string | null;          // null = no changes needed, or never checked
  feedback: JournalFeedbackItem[];       // ≤ 5
  overallComment: string | null;         // in the native language
  checkedAt: string | null;              // ISO-8601
  checkCount: number;
  feedbackStale: boolean;                // content edited since the last check
  editable: boolean;                     // entryDate is today
};

type JournalEntrySummary = {
  id: number;
  entryDate: string;
  preview: string;                       // ≤ 120 chars
  checked: boolean;
  correctionCount: number;
};
```

## New endpoint — Home Dashboard

`GET /api/dashboard/summary` returns one object (based on DDD p.30, extended for the Iteration Plan's Feature 3 stories) and must answer in **≤ 2 s**. `?range=7d|30d|all` selects the trend window (default `30d`). The full TypeScript types, empty shapes, service functions and ticket ownership are in [features/home-dashboard.md](features/home-dashboard.md) → **Integration contract**, which wins if this example and that section differ.

```json
{
  "profile": { "firstName": "Alex", "photo": "/uploads/…", "nativeLanguage": "English", "targetLanguage": "Korean",
               "proficiency": "Beginner", "profileComplete": true },
  "learning": { "wordsLearned": 86, "gamesPlayed": 42, "xp": 1240, "level": 3, "xpIntoLevel": 240, "xpPerLevel": 500,
                "avgPronunciationScore": 78 },
  "social": { "friends": 4, "messagesThisWeek": 23, "callsAndMeetingsThisWeek": 2,
              "mostActivePartner": { "id": 31, "firstName": "Jisoo", "photo": "/uploads/…" } },
  "streak": { "days": 5, "practicedToday": false },
  "trends": { "range": "30d", "bucket": "day",
              "points": [{ "date": "2026-10-01", "xpEarned": 60, "activities": 4 }] },
  "milestones": { "recent": [{ "badgeId": 3, "name": "Game Enthusiast", "icon": "🎮", "tier": "bronze", "earnedAt": "…" }],
                  "next": [{ "badgeId": 7, "name": "Grammar Guru", "icon": "📚", "tier": "silver", "progress": 8, "goal": 10 }] },
  "upcoming": { "meetings": [{ "id": 12, "partner": { "id": 44, "firstName": "Minji", "photo": null },
                               "startsAt": "2026-10-04T19:00:00-04:00", "endsAt": "2026-10-04T20:00:00-04:00", "topic": null }],
                "pending": { "friendRequests": 1, "challenges": 2, "teamInvites": 0, "callInvites": 0,
                             "items": [{ "type": "challenge", "id": 9, "from": { "id": 31, "firstName": "Jisoo", "photo": null },
                                         "detail": "grammar-quiz", "createdAt": "…" }] } },
  "recommendations": [
    { "key": "meeting:12", "priority": 1, "reasonKey": "meetingSoon", "params": { "name": "Minji", "hours": 2 },
      "action": { "route": "/schedule" } },
    { "key": "say-hi:31", "priority": 3, "reasonKey": "sayHi", "params": { "name": "Jisoo" },
      "action": { "route": "/chat/31" } }
  ],
  "activity": [{ "id": 77, "type": "postcard", "actor": { "id": 44, "firstName": "Minji", "photo": null },
                 "preview": "Happy Chuseok!", "entityType": "postcard", "entityId": 5, "isRead": false, "createdAt": "…" }]
}
```

`learning.xpIntoLevel` is the XP earned inside the current level (`useraccount.xp`). `learning.xpPerLevel` is the XP needed to finish the **current** level under the game's level rule (`xpForLevel(level)` in `gameConfig.js`, today `level × 500`), so `xpIntoLevel / xpPerLevel` is the level progress bar. The `500` in the example is only right at level 1 (task 003, D3). `avgPronunciationScore` is `null` until the user has completed a pronunciation drill. `trends.points[].activities` follows the activity definition in [features/home-dashboard.md](features/home-dashboard.md) → Rules.

Recommendation text is returned as **a key + parameters** (`reasonKey`, `params`), so the frontend renders the reason and the button label in EN or KO with `t()`.

Other dashboard endpoints:
- `POST /api/dashboard/recommendations/:key/dismiss` → 204. Hides that card for 24 h (`RecommendationDismissal`).
- `POST /api/dashboard/activity/read` `{ ids: number[] }` → 204. Marks the caller's feed items read; other users' ids are ignored. 400 `{ code: 'VALIDATION_ERROR' }` unless `ids` is an array of 1–50 positive integers.

Any other user who appears in the response (partner suggestions, most active partner, online friend) is shown with **only** `id, firstName, photo` (plus `nativeLanguage, targetLanguage, score, reasons` for match suggestions). Never email, age, or other private fields.

The v5 `GET /api/v1/dashboard/:userId` was removed in task 009 (D6KELE-19): nothing in the frontend called it, and `GET /api/dashboard/summary` replaces it.

## New endpoint — Scheduled call connected (task 030)

`POST /api/v1/meetings/:meetingId/connected` — no body. The frontend calls it once per call-page visit, when the partner's stream first appears in a scheduled meeting (`/call/<numeric id>`). Direct calls (`direct-…`) are counted when the invite is accepted and must not call it.

- Identity is the session (`req.user.id`); any `userId` in the body or query is ignored.
- **204** always on success, including a repeat the same local day (nothing changes) and a recording failure (logged, never breaks the call). **400** `VALIDATION_ERROR` bad id, **401** not logged in, **403** `FORBIDDEN` unless the caller is the meeting's `user1_id` or `user2_id`, **404** `NOT_FOUND` unknown meeting.
- Effect: `UserDailyActivity.callsCompleted` +1 for the caller only, on their local date (`default_time_zone`), once per user per meeting per day (`MeetingCallActivity`).

## Games and individual quests (v5 endpoints, documented in task 076)

All three take the v5 `userId` and check it with `self()` (403 unless it's the session user). Individual quest progress has **one implementation**, `Service/questService.js`. These endpoints and `gameLogicRoutes`' per-game `/submit` all call it.

`POST /api/games/submit`: a finished solo game. Body: `{ userId, gameType, score, totalQuestions }`, where `gameType` is `term-matching` | `grammar-quiz` | `pronunciation-drill`.
- **200:**
  ```json
  { "errorCode": 0, "xpAwarded": 40, "totalXp": 80, "level": 1, "xpToNext": 500, "leveledUp": false, "newBadges": [],
    "quests": [{ "questId": 2, "title": "First Term Match", "gameType": "term-matching", "progress": 1, "goal": 1,
                 "xpReward": 25, "completed": true, "justCompleted": true }],
    "questXpAwarded": 40 }
  ```
  - `xpAwarded` is the **game's** XP only.
  - `totalXp`, `level`, `xpToNext` and `leveledUp` are the account **after** game XP **and** quest XP (task 076, D3).
  - `quests` lists the quests this game advanced: active individual quests of that `gameType` plus "any game" quests (`gameType` NULL). A completed quest that didn't reset is left out.
  - `justCompleted` is true only on the request that completed (and paid) the quest.
- **Order:** game XP, then the `GameSession` and `UserDailyActivity` writes, then quests, then badges.
  - A quest failure is logged and returns `quests: []` and `questXpAwarded: 0`. The game still counts.
- **Errors:** 400 for a missing or invalid result, 401 not logged in, 403 for someone else's `userId`, 404 unknown user.

`GET /api/quests/user/:userId`: every active individual quest with the user's progress.
- Returns `{ quests: [{ ...Quest, userProgress, completed, completedAt }] }`.
- **Writes on read:** it creates a missing progress row and applies daily/weekly resets, as v5 did.

`POST /api/quests/user/increment`: body `{ userId, gameType }`. It's the same advance as a game submit, for callers that don't submit a game.
- Returns `{ updated: [{ questId, progress, completed }] }`.

**Quest rules** (`questService`):
- **Resets** (`questNeedsReset`): `daily` resets on a new server-local date, and `weekly` resets 7 × 24 h after `lastResetAt`. `permanent` never resets. The dashboard's rule 8 reads the same function.
- **Paying once:** completing a quest pays `xpReward` (with level-ups), adds `UserDailyActivity.xpEarned` and one `quest_completed` activity event, **once**.
  - Each user's quest writes run one at a time: a `SELECT … FOR UPDATE` lock on the user's `useraccount` row, held until commit, in a READ COMMITTED transaction. Without it, a second request would hit the `unique_user_quest` key (migration 18) or pay twice.
  - Completion is also claimed with a conditional `UPDATE … WHERE completed = 0`.
- **Team quests** advance only through `POST /api/quests/team/increment` ("Play this quest" in Team Battles). Solo games don't advance team quests: they stay a Team Battle mechanic (decided 2026-11-29, D6KELE-80 plan D6).

## Changed v5 endpoint — Accept friend request (task 071)

`PUT /api/v1/friendRequests/:requestId/accept`, body `{ "userId": <the session user> }` (v5 shape, checked by `self('body.userId')`). Only the request's recipient can accept.

- Status codes and error bodies are unchanged: **400** missing ids or the request isn't `pending`, **403** not the recipient, **404** unknown request.
- After the accept commits, both users are checked for **friends badges only** (task 037). Each newly earned badge also records a `badge_earned` activity event for its owner.
- **200** body (additive since task 071, D6KELE-76):
  ```json
  {
    "message": "Friend request accepted",
    "newBadges": [
      { "id": 12, "name": "Social Butterfly", "description": "Add your first friend", "icon": "🦋", "tier": "bronze", "category": "social" }
    ]
  }
  ```
  `newBadges` is always present: the **accepting user's** new badges (same shape as the game endpoints' `newBadges`), `[]` when none were earned or the badge check failed (the failure is logged and never fails the accept). The requester's badges are never returned; they see them in the activity feed.

## AI rate limiting

- Applies to every endpoint that calls the LLM Gateway (tutor messages, session start/end, AI assistant, translate).
- Covered today: `POST /api/tutor/sessions/:id/messages` (tutor bucket), `POST /api/tutor/sessions` and session end (other bucket), and, since task 040, `POST /api/v1/ai-assistant/chat` (text and voice) and `POST /api/v1/translate` (other bucket, shared with the tutor's start/end). One assistant message counts as **one** call, however many Gemini calls it makes internally. `POST /api/v1/ai-assistant/parse/:chatId` does not call an AI yet, so it isn't limited; whoever adds the AI call there must apply the limit (`requireAiAllowance('other')` + `recordAiOtherCall`).
- Per user per **local day** (user's time zone): **50 tutor messages** and **20 other AI calls** (team decision 2026-10-11). Set by `AI_DAILY_TUTOR_MESSAGES` (default 50) and `AI_DAILY_OTHER_CALLS` (default 20).
- **Journal bucket (task 062):** `POST /api/journal/today/check`, **3 per local day** (team decision 2026-11-19), `AI_DAILY_JOURNAL_CHECKS` (default 3), counter `UserDailyActivity.journalChecks`. Separate from the tutor and other buckets. Same check-before / count-after rule, so a failed check isn't counted.
- Counters survive restarts and work across processes (stored in MySQL: tutor messages via `UserDailyActivity.tutorMessages`, other calls via `UserDailyActivity.aiOtherCalls`, task 026). The check happens before the AI call and the counter goes up when the result is saved, so a failed AI call isn't counted. Two requests from the same user at the same moment can go one over the limit (task 026, D9). `TutorMessage.tokenCount` is recorded for measuring real quota use.
- Over limit → 429 `{ code: "RATE_LIMITED", message, retryAfterSeconds, scope }`. `scope` tells the UI which limit was hit (llm-options.md D1, approved 2026-11-03 in task 025):
  - `"user"`: the learner's own daily limit. `retryAfterSeconds` = seconds until the learner's local midnight.
  - `"service"`: the shared Gemini free-tier quota is used up on every model (LLM Gateway). `retryAfterSeconds` comes from Google: its retry delay for per-minute limits, or the seconds until **midnight Pacific** for daily limits.
- The AI is unreachable, too slow (> 10 s), overloaded or misconfigured, or returns invalid output twice → 503 `{ code: "AI_UNAVAILABLE", message }`.
- Revisit the values after measuring real usage against the Gemini free-tier quota.
