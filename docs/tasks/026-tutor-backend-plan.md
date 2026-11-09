# Task 026 plan — AI Tutor backend

Status: **approved by the ticket owner (Davis Ryan), 2026-11-03: all recommendations (D1–D12) as written.** Implemented on `task/026-tutor-backend`.

Task: [026-tutor-backend.md](026-tutor-backend.md) · Jira D6KELE-12

## What the code does today (findings)

1. **No tutor code or tables exist.** Other code already expects them:
   - `progressService` counts `TutorVocabulary` "once it exists";
   - `UserDailyActivity` has `tutorMessages` and `tutorSessions`;
   - streaks and trends already count both (home-dashboard.md → Rules);
   - the dashboard's "Try the tutor" card is behind `dashboard.tutorEnabled: false` in `config/game-runtime.json`.
2. **The gateway (D6KELE-8, PR #30) isn't merged.** This branch is stacked on `task/025-llm-gateway` (D1). Its `generateTutorTurn` accepts a finished `systemPrompt`, so this ticket builds the prompt (task 025, D3).
3. **Seeders never run in production.** `package.json` has no seed script, and Plesk only runs `npm run migrate`. D6KELE-53 seeded catalog data with a migration (`28seed-ProfileInterests.cjs`) for that reason. The next migration number is **29**.
4. **`UserDailyActivity` has no counter for "other" AI calls or for tutor XP.** api.md says the other-call counter is "a counter column or table added with the limiter task". The 100-per-day tutor XP cap (ai-tutor.md Behavior 5) needs today's tutor XP, and `xpEarned` mixes all XP. `dailyActivityService.recordActivity` is the one writer and takes a transaction.
5. **XP:** `gameLogicRoutes.awardXp` reads the account, adds XP, levels up with `xpForLevel` and saves. It isn't exported, and it doesn't lock the row. The tutor needs the same level-up rule inside its transaction.
6. **Proficiency values** are `Beginner / Elementary / Intermediate / Proficient / Fluent` (`CreateProfile.tsx`), matching tutor-scenarios.md 2.3. Languages are `Korean` / `English`.
7. **The specs disagree in two places:**
   - data-model.md lists `title_en`, `title_ko` and a single `description`; api.md returns `titleEn`, `titleKo` and `description`; tutor-scenarios.md wrote both `description_en` and `description_ko` (G1).
   - api.md doesn't define the `session` and message objects.
8. **Testing:** HTTP tests use `createApp()` with a `MemoryStore` session (pattern: `dashboardRecommendations.http.test.js`). DB tests need `DB_HOST`. I'll run MySQL 8 with `docker compose up -d db` and the import from development.md, plus `npm run migrate`, in a separate compose project so your local DB isn't touched. The gateway is stubbed with `t.mock.method(llmGateway, 'generateTutorTurn')`.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | Branch base | (a) Stacked on `task/025-llm-gateway`; the PR targets `main` and merges after #30. (b) From `main`, with a stubbed gateway (the ticket's fallback) | **(a).** The real gateway is ready, and both PRs are yours. Until #30 merges, the PR diff also shows #30's commits; I'll say so in the description |
| D2 | How the 14 scenarios reach production | (a) A **data migration** `31seed-TutorScenario.cjs` that upserts rows from `src/data/tutorScenarios.cjs` (by `slug`). After Dr. Kim's review, a prompt edit is a new one-line migration that runs the same upsert. (b) `seeder-TutorScenario.cjs` (the ticket's name) plus a new `npm run seed` step in the Plesk deploy docs | **(a).** It runs where production already runs things (`npm run migrate`), as D6KELE-53 did. With (b), someone has to remember a second deploy step |
| D3 | Scenario description in two languages (G1) | (a) `description_en` + `description_ko` columns; the API returns `descriptionEn` / `descriptionKo` like the titles. (b) One `description` column in English | **(a).** The text is already written in both languages, and the UI shows it in the learner's language. **Changes data-model.md and api.md** (`description` → `descriptionEn` / `descriptionKo`) |
| D4 | Running summary storage (G4) | (a) A new `TutorSession.contextSummary` TEXT column, internal only; `summary` holds only the recap (D6KELE-32). (b) Reuse `summary` | **(a).** Different readers. Under (b), a session that's never ended would show model notes where the UI expects a recap |
| D5 | Free-conversation prompts (G2) | (a) Server constants per target language (tutor-scenarios.md section 4). (b) Hidden `TutorScenario` rows | **(a).** Keeps `scenarioId = null` meaning "free", as the spec says |
| D6 | When to ask for a summary (G11) | (a) `summarizeOlder = true` on every turn once the session has ≥ 12 stored messages, i.e. the oldest one is about to leave the window. The returned `contextSummary` replaces the stored one. (b) Only every N turns | **(a).** No extra call, nothing to track, and the model always sees the turn that's leaving. The cost is about 150 output tokens per turn after turn 12 |
| D7 | Feedback language when native = target (G6) | (a) Use English. (b) Block it in the profile form | **(a)** in the prompt builder. (b) is a separate frontend question |
| D8 | Daily counters for the limiter and the XP cap | (a) Migration **29** adds `aiOtherCalls` and `tutorXpEarned` (INT, default 0) to `UserDailyActivity`, written through `recordActivity`. Tutor messages are counted in `tutorMessages`. (b) A separate `AiUsage` table | **(a).** Same row, same local day, same atomic upsert that already exists. Neither column changes the dashboard's activity or streak rules |
| D9 | Limiter race (two requests from the same user at once) | (a) Check today's counts **before** the AI call, and add 1 in the same transaction that saves the messages. Two simultaneous requests at 49 could both pass, so the limit can overshoot by about one. A failed AI call isn't counted. (b) Reserve the slot atomically first (`UPDATE … WHERE tutorMessages < 50`), so failed calls count too | **(a).** The limit guards against abuse, not billing, and learners shouldn't lose a message to a Gemini error. A transaction can't stay open across a 10 s AI call |
| D10 | Saving corrections: here or in D6KELE-32? (Both tickets are yours) | (a) **Here**: `correctedText` and `feedback` go into the learner's `TutorMessage` row (the columns are created here anyway) and come back in the response. D6KELE-32 keeps vocabulary, `mastered`, `/end`, the summary and the bonus XP. (b) As the ticket says: return them now, store them in D6KELE-32 | **(a).** It's the same insert in the same transaction. Under (b), D6KELE-32 would reopen this flow just to add two fields |
| D11 | The `session` and message objects (api.md doesn't define them) | `session`: `{ id, scenario: { id, slug, titleEn, titleKo } \| null, targetLanguage, proficiencyLevel, status, messageCount, xpEarned, saveHistory, voiceEnabled, summary, startedAt, endedAt }`. Message: `{ id, role, inputMode, content, correctedText, feedback, createdAt }`. `POST …/messages` → `{ userMessage, reply, newVocabulary, xpEarned }`, where `reply` is the assistant message and `xpEarned` is this turn's XP. **Never** `systemPrompt`, `contextSummary`, `tokenCount` or `userId` | **As listed**, added to api.md. `newVocabulary` is passed through from the gateway (D6KELE-32 stores it) |
| D12 | Start and profile edge cases | Start needs `target_language` and `target_language_proficiency` → otherwise 400 `VALIDATION_ERROR` ("Complete your profile…"). A scenario in another target language or inactive → 404. If the opening-line call fails, **no session is created** (503/429 passed through). Starting a new session doesn't end others | **As listed.** Nothing in the specs says one active session at a time, so I won't invent it. The list shows each session's status |

## Implementation details (my call, listed for the report)

- **Migrations:**
  - `29add-tutor-counters-to-UserDailyActivity.cjs`: the D8 columns.
  - `30create-Tutor-tables.cjs`: four tables in FK order, `utf8mb4`, the indexes from data-model.md (`TutorSession(userId, status)`, `TutorMessage(sessionId, id)`, UK `TutorVocabulary(userId, term, language)`); `down` drops them in reverse.
  - `31seed-TutorScenario.cjs`: the D2 upsert; `down` deletes the 14 slugs.
  - The numbers shift by one if something merges first.
- **Models:** `TutorScenario`, `TutorSession`, `TutorMessage` and `TutorVocabulary` (`TutorVocabulary` so `progressService` picks it up), with associations. Plus `UserDailyActivity` + `DAILY_ACTIVITY_COUNTERS` gain the two counters. `database/schema.mysql.sql` is updated to match.
- **`src/data/tutorScenarios.cjs`:** the 14 rows, copied verbatim from tutor-scenarios.md section 3. CommonJS, so the migration can `require` it and ESM can import it.
- **`src/Service/tutorPrompts.js`** (pure; no DB):
  - shared rules 2.1–2.6, the level guide 2.3, language notes 2.4a/b and free prompts section 4, all copied verbatim;
  - `buildSystemPrompt({ targetLanguage, nativeLanguage, level, scenarioPrompt })` fills only the documented placeholders.
- **`src/Service/tutorLimits.js`:**
  - `checkAiAllowance(userId, kind, { at })` → `null`, or `{ retryAfterSeconds }` until the user's local midnight;
  - limits from `AI_DAILY_TUTOR_MESSAGES` (default 50) and `AI_DAILY_OTHER_CALLS` (default 20);
  - exported so D6KELE-32's `/end` reuses it.
  - `secondsUntilMidnight(at, timeZone)` moves into `localDate.js`, and the gateway's `secondsUntilPacificMidnight` calls it (no behavior change; its tests stay).
- **`src/Service/tutorService.js`:**
  - `listScenarios`, `startSession`, `listSessions(userId, { limit = 20 (max 50), before })` (cursor = session id), `getSession`, `sendMessage`, `updateSession`, `deleteSession`;
  - pure shaping helpers (`shapeSession`, `shapeMessage`, `buildHistory`) for unit tests;
  - errors are thrown as a small `TutorError(status, code, message)`; the controller maps both it and `LlmError` to api.md bodies (D1 of task 025: per-user limit → `scope: "user"`).
- **`sendMessage` order:**
  1. load the session (404/403/409 if not `active`) and check the limit;
  2. load the last 12 messages, the summary and the profile's `native_language` (the only profile field used, and only to choose the feedback language);
  3. call the gateway (`inputMode` passed through, G12);
  4. one transaction:
     - insert both messages (user: `inputMode`, `speechDurationMs`, `correctedText`, `feedback`; assistant: `tokenCount`);
     - `messageCount += 1` (learner messages);
     - XP = `tutorXpPerMessage` (2), capped by `tutorDailyXpCap` (100) minus today's `tutorXpEarned`;
     - `xpEarned += xp` and the new `contextSummary` when one was returned;
     - add XP to `useraccount` with the level-up rule, row locked (`SELECT … FOR UPDATE`);
     - `recordActivity({ tutorMessages: 1, tutorSessions: first message ? 1 : 0, xpEarned, tutorXpEarned }, { transaction })`.
- **`startSession`:**
  - limit check (`other`), then the opening-line call (`userText: null`);
  - then one transaction: the session, the assistant message and `recordActivity({ aiOtherCalls: 1 })`.
  - No XP and no `tutorSessions` until the first learner message (data-model.md: "1 per tutor session with ≥ 1 learner message").
- **Validation** with zod in the service:
  - `content` 1–1000 characters after trimming (security.md);
  - `inputMode` `text|voice`;
  - `speechDurationMs` 0–600000, voice only;
  - `scenarioId` a positive integer or null;
  - PATCH accepts only `voiceEnabled` / `saveHistory` booleans.
  - Errors → 400 `VALIDATION_ERROR` with `details`.
- **`config/game-runtime.json`:** add `tutorXpPerMessage: 2`, `tutorSessionBonusXp: 10`, `tutorSessionBonusMinMessages: 5` and `tutorDailyXpCap: 100` (ai-tutor.md Behavior 5), read through `gameConfig.js`. The two bonus values are for D6KELE-32. `dashboard.tutorEnabled` stays `false` until D6KELE-15 ships the UI.
- **Routes:** `src/route/tutorRoutes.js` mounted at `/api/tutor` in `api.js`. `app.js` already applies auth and the origin check.
- **`DELETE`:** the session row is removed (messages cascade). Vocabulary keeps its rows (`sessionId` SET NULL), so learned words survive.
- **Docs:**
  - data-model.md: D3, D4, D8 columns;
  - api.md: D3, D11, D12, and `scope: "user"`;
  - ai-tutor.md: link the prompt builder;
  - tutor-scenarios.md 6.2: G1, G2, G4, G6, G11, G12 marked decided, as that section asks the D6KELE-12 owner to do.

## Steps and tests

Each step includes its tests in the same commit.

1. **Counters and config:**
   - migration 29;
   - `DAILY_ACTIVITY_COUNTERS`;
   - the game-runtime keys + `gameConfig` getters;
   - `secondsUntilMidnight`.
   - Tests: `cleanDeltas` keeps the new counters; `gameConfig` defaults and validation; `secondsUntilMidnight` in Seoul and New York, including a daylight-saving day; the gateway tests stay green.
2. **Tables and models:**
   - migration 30 + models + `schema.mysql.sql`.
   - DB test: a session, a message and a vocabulary row; deleting the user cascades; deleting a session nulls vocabulary `sessionId`.
   - Run `up` / `down` / `up` on a fresh DB.
3. **Scenario data and seed:**
   - `tutorScenarios.cjs` + migration 31.
   - Unit test: 14 rows, unique slugs, 7 per language, every field present, and every `systemPrompt` has the six sections.
   - DB: running it twice still gives 14 rows; `down` removes them.
4. **Prompt builder.** Unit tests:
   - each level row and language block;
   - free vs scenario;
   - native = target → English (G6);
   - no `{{` left in the output;
   - the assembled café example matches tutor-scenarios.md 4.1 except the rules elided there.
5. **Limits.** Unit tests (pure decision function): under, at and over each limit, `retryAfterSeconds` to local midnight, env overrides.
6. **Service + routes.** HTTP tests with a stubbed gateway; the DB cases run when `DB_HOST` is set:
   - 401 on every route;
   - 403 on another user's session (GET, POST message, PATCH, DELETE);
   - 404 for an unknown session or scenario;
   - 409 posting to a non-active session;
   - 400s: content length, inputMode, missing profile language, PATCH fields;
   - the scenario list for a Korean learner has 7 rows and no `systemPrompt`; JSON responses never contain `systemPrompt`, `contextSummary`, `tokenCount` or `userId` (AC1);
   - start → opening message stored; the gateway called with `userText: null`; `aiOtherCalls` + 1;
   - 10+ turns (AC2). On turn 13 the gateway receives 12 history turns, `summarizeOlder: true` and the stored summary, and the new summary is saved (AC2);
   - XP 2 per message, the cap at 100 (a pre-filled `tutorXpEarned`), level-up, `tutorMessages` and `tutorSessions` counted once (AC2, Behavior 5);
   - the 51st message → 429 `RATE_LIMITED` with `scope: "user"`, counted from the MySQL row, so it survives a restart (AC3);
   - the gateway's `LlmError` is passed through as 429/503 and nothing is stored;
   - the opening call fails → no session row;
   - PATCH and DELETE work; the list is paginated and newest first.
7. **Docs** (D3, D4, D8, D11, G decisions).
8. **Checks:**
   - `npm run verify` with and without the DB;
   - `npm run lint`;
   - migrations 29–31 `up` / `down` (by name) / `up` on a freshly imported DB (AC4);
   - a manual run against the real server with the stubbed gateway, if useful.
   - A real-Gemini run only if your dev key is in place by then.

## Risks

- **Stacked on #30.** If #30 changes in review, this branch is rebased. That's a merge commit, not a rewrite of pushed history.
- **The prompt text is a draft** (Dr. Kim hasn't reviewed it yet; D6KELE-27 hasn't tested it). D2 makes later edits a one-line migration.
- **D9's overshoot:** the same user, two tabs, at message 50 could get 51. That's accepted for an abuse cap.
- **Migration numbers** collide if another PR adds 29 first. I'll renumber before merge if needed.
- **Two messages sent at once in the same session** can both read the same history. The frontend (D6KELE-15) disables Send while waiting. A server-side guard would need a lock column, which is out of scope. Noted for D6KELE-15.

## Changes during implementation

1. **Prompt text and scenarios are generated from tutor-scenarios.md**, not retyped:
   - `src/data/tutorScenarios.cjs` (section 3) and `src/data/tutorPromptText.js` (sections 2.1–2.6 and 4).
   - Tests compare them with the doc word for word, so an edit to one without the other fails CI.
   - The only change: the `[proposed, G3]` / `[proposed, G11]` review markers in 2.6 aren't sent to the model.
2. **Seed migration `down`:** it deletes the catalog rows no session uses. Rows a session still uses are deactivated, because `TutorSession.scenarioId` is `RESTRICT`: a scenario is never deleted under a session, and `NULL` already means free conversation.
3. **The upsert doesn't reactivate scenarios.** Running it again refreshes the text, but a scenario someone switched off stays off.
4. **`addXpToLevel`** is a new pure helper in `gameConfig.js`. The tutor uses it inside its transaction with the account row locked. The game routes' own copies of the level-up loop are untouched (out of scope).
5. **`secondsUntilMidnight(at, timeZone)`** now lives in `localDate.js`. The gateway's `secondsUntilPacificMidnight` calls it; its tests are unchanged and pass.
6. **New error code `SESSION_NOT_ACTIVE`** for the 409, added to api.md's code list. 429s also set a `Retry-After` header.
7. **`GET /sessions` returns an array** of `session` objects (paging with `?before=<last id>`), and a message's `feedback` is always an array (`[]` when there's nothing).
8. **Test strength:** I broke the service on purpose in a throwaway copy:
   - no ownership check, no daily limit, no XP cap, `contextSummary` leaked into the session object, `tutorSessions` counted on every message, corrections not stored, no "active" check: **each made a test fail**;
   - an uncapped history query and summarizing one turn later: **no test failed, and the behavior doesn't change.** `buildHistory` and the gateway also cap at 12, and the stored count is always odd (opening + pairs). `test/tutorService.test.js` now pins both rules directly.
9. **`database/schema.mysql.sql` runs `CREATE DATABASE` / `USE languageexchangematchmaker` itself.** To check it, I loaded a renamed copy into a scratch database.

## Results

- **Database setup:** MySQL 8 in a throwaway container on its own Docker network (your local DB untouched). I imported `database-import-all-in-one.sql`, then ran `npm run migrate`.
- **`npm run verify` with the DB:** 227/227 files parse; **630 tests: 628–629 pass, 0 fail.** The 1–2 skips are an existing identity-guard test that skips depending on the sample data ("no two profiles without a friendship row"), as on the baseline.
- **`npm run verify` without the DB:** 477/477 pass.
- **New tests:** `tutor.http.test.js` (15), `tutorService.test.js` (10), `tutorPrompts.test.js` (11), `tutorScenarios.test.js` (7), `tutorLimits.test.js` (7), `tutorTables.db.test.js` (4), plus additions to `gameConfig`, `localDate` and `dailyActivityService`.
- **`npm run lint`:** no errors or warnings.
- **AC4:** on a freshly imported DB, migrations 29–31 applied; undone one by one by name (31 → 30 → 29, each checked: scenarios gone, tables gone, columns gone); applied again (4 tables, 2 columns, 14 scenarios). `schema.mysql.sql` loads cleanly and creates the same tables and columns.
- **Not run:** a real Gemini call (no dev key yet; the gateway is stubbed in every test), and a manual browser check (no frontend in this ticket; the HTTP tests go through the real app and a real MySQL).
