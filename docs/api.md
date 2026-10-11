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
| Express (LLM Gateway) → Gemini | HTTPS, `@google/generative-ai` SDK | API key server-side only |
| Browser ↔ Web Speech API | Browser-internal | Only resulting **text** is sent to our server |
| Browser → Express → Agora | `POST /api/v1/agora/token` returns a token valid 1 h (`AGORA_TOKEN_EXPIRE_SECONDS`) | Media flows browser↔Agora |

## Route prefixes (current)

| Prefix | Defined in | Contents |
|---|---|---|
| `/api/login`, `/api/logout`, `/api/getUser/:userId`, `/api/getProfile/:userId`, `/api/findMatch/...` + legacy non-`/api` routes (`/Register`, `/Chat`, …) | `src/route/web.js` | Auth and legacy routes |
| `/api/v1/*` | `src/route/api.js` | Most features: users, profile, friends, discover, meetings, chats/messages, postcards, AI assistant, translate, agora token, dashboard |
| `/api/games`, `/api/teams`, `/api/quests`, `/api/badges`, `/api/challenges`, `/api/upload` | `src/route/*Routes.js` | Feature routers |
| `/api/health`, `/api/db-health` | `server.js` | Ops checks (public) |

Note for Plesk: only paths under `/api` and `/uploads` reliably reach Node in production. **All new endpoints go under `/api`.**

## Conventions for new endpoints

- **Identity comes from the session, never from the request.** New endpoints must not accept `userId` in the path, query or body for "who am I". Use `req.user.id` (set by the auth middleware; see `tasks/001-session-auth.md`). A `:userId` path param is only for reading **another** user's public data.
- **Status codes:** 200 OK / 201 Created / 400 invalid input / 401 not logged in / 403 not yours / 404 not found / 429 rate limit / 500 server error.
- **Error body:** `{ "message": "<human readable>", "code": "<MACHINE_CODE>" }`. Codes in use: `UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`, `RATE_LIMITED`, `AI_UNAVAILABLE`. v5 endpoints return `{ errorCode, message }` with mixed statuses. Don't change them unless a task says to.
- **Validation:** validate bodies with `zod` (already a backend dependency). Return 400 with the field errors in `details`.
- **JSON naming:** camelCase in new endpoints. v5 profile fields stay snake_case (`target_language`, …) because the frontend already depends on them.
- **Times:** ISO-8601 with offset. The server converts to the user's `default_time_zone` where the DDD says so (dashboard meetings, daily activity).

## New endpoints — AI Tutor

DDD gives the message contract (example in DDD p.29). The other routes were proposed to deliver features/ai-tutor.md and **approved by the team on 2026-10-11**.

| Method & path | Body | Response | Errors |
|---|---|---|---|
| `GET /api/tutor/scenarios` | — | `[{ id, slug, titleEn, titleKo, description, targetLanguage, difficulty }]` filtered to `isActive` and the caller's target language. **No `systemPrompt`.** | 401 |
| `POST /api/tutor/sessions` | `{ scenarioId: number \| null, voiceEnabled?: boolean, saveHistory?: boolean }` | 201 `{ session, openingMessage }` | 400, 401, 404 scenario, 429 |
| `GET /api/tutor/sessions` | — | Caller's sessions, newest first, paginated `?limit&before` | 401 |
| `GET /api/tutor/sessions/:id` | — | `{ session, messages[] }` | 401, 403, 404 |
| `POST /api/tutor/sessions/:id/messages` | `{ content: string (1..1000), inputMode: "text"\|"voice", speechDurationMs?: number }` | `{ userMessage, reply, newVocabulary[], xpEarned }` (DDD example) | 400, 401, 403, 404, 409 session not active, 429, 503 `AI_UNAVAILABLE` |
| `PATCH /api/tutor/sessions/:id` | `{ voiceEnabled?, saveHistory? }` | `{ session }` | 400, 401, 403 |
| `POST /api/tutor/sessions/:id/end` | — | `{ session }` incl. `summary`, `xpEarned` | 401, 403, 409 |
| `DELETE /api/tutor/sessions/:id` | — | 204 | 401, 403 |
| `GET /api/tutor/vocabulary` | `?mastered=true\|false` | `[{ term, translation, language, timesSeen, mastered, lastSeenAt }]` | 401 |

## New endpoint — Home Dashboard

`GET /api/dashboard/summary` returns one object (DDD p.30) and must answer in **≤ 2 s**:

```json
{
  "progress": { "xp": 1240, "level": 3, "streakDays": 5, "badges": 7,
                "vocabularyLearned": 86, "speakingMinutesThisWeek": 18,
                "last30Days": [{ "date": "2026-10-01", "xpEarned": 60 }] },
  "upcoming": { "meetings": [{ "id": 12, "partner": "Minji", "startsAt": "2026-10-04T19:00:00-04:00" }],
                "pending": { "friendRequests": 1, "challenges": 2, "teamInvites": 0 } },
  "recommendations": { "partners": [{ "id": 31, "firstName": "Jisoo", "photo": "/uploads/…", "nativeLanguage": "Korean", "targetLanguage": "English", "score": 0.86, "reasons": ["Language swap", "2 shared interests"] }],
                       "quests": [{ "id": 4, "title": "Win 3 grammar quizzes", "progress": 1, "goal": 3 }],
                       "tutorPrompts": [{ "scenarioId": 2, "title": "Ordering at a café" }] },
  "activity": [{ "id": 77, "type": "postcard", "actor": "Minji", "preview": "Happy Chuseok!", "isRead": false, "createdAt": "…" }]
}
```

Plus `POST /api/dashboard/activity/read` `{ ids: number[] }` → 204, which marks the caller's feed items read.

Partner recommendations contain **only** `id, firstName, photo, nativeLanguage, targetLanguage, score, reasons`. Never email, age, or other private fields.

The existing `GET /api/v1/dashboard/:userId` (v5) stays until the new Home page replaces `DashboardHome.tsx`. Then delete it.

## AI rate limiting

- Applies to every endpoint that calls the LLM Gateway (tutor messages, session start/end, AI assistant, translate).
- Per user per **local day** (user's time zone): **50 tutor messages** and **20 other AI calls** (team decision 2026-10-11). Set by `AI_DAILY_TUTOR_MESSAGES` (default 50) and `AI_DAILY_OTHER_CALLS` (default 20).
- Counters survive restarts and work across processes (stored in MySQL: tutor messages via `UserDailyActivity.tutorMessages`, other calls via a counter column or table added with the limiter task). `TutorMessage.tokenCount` is recorded for measuring real quota use.
- Over limit → 429 `{ code: "RATE_LIMITED", message, retryAfterSeconds }` (seconds until local midnight).
- Revisit the values after measuring real usage against the Gemini free-tier quota.
