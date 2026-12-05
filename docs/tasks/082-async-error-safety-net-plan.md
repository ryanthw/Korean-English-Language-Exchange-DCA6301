# Plan: Task 082, async handlers can crash the server; add a process-level safety net (D6KELE-74)

**Status:** decisions made by the ticket owner (Ryan Walker), 2026-12-02. Branch `task/082-async-error-safety-net` (082 was free on origin and in open PRs on 2026-12-02).

**Ticket:** [D6KELE-74](https://dca-6301.atlassian.net/browse/D6KELE-74) (Sprint 3). Found during D6KELE-60 / PR #40. **Refs:** `test/chatErrors.http.test.js` (the test pattern), `src/controller/tutorController.js` (`handle()`, an existing per-controller wrapper).

## Problem

Express 4 doesn't catch a rejected async handler, the app had no error middleware, and Node 24 ends the process on an unhandled rejection. One unguarded `await` failing took down every user's in-flight requests.

## Handlers on the ticket (checked 2026-12-02)

| Handler | Finding |
|---|---|
| `APIController.getProfileByUserId` | A helper, not a handler. Both callers (`getDiscoverUsers`, `sendFriendRequest`) call it inside `try`. Safe |
| `matchingController.handleGetUser` | The controller no longer exists |
| `userController.handleGetUser` | Rewritten with `try/catch` in task 077 (D6KELE-77). Safe |
| `userController.handleGetProfile` | No longer exists (route removed in task 044) |
| `userController.handleTranslator` (`POST /Translator`) | **Unguarded** |
| `userController.handleDataPopulation` (`GET /populateData`) | **Unguarded, never responds**, and lets any logged-in user create 100 sample accounts |
| `transcriptController.generateTranscript`, `getTranscripts` | **Unguarded** |
| `assistantController.parseConversation` | Guarded, but returned `e.message` on a 500 |

Also unguarded, found by a scan of `controller/` and `route/`: `homeController.getHomePage` (`GET /`). Every inline handler in `route/*.js` already has `try/catch`.

## Decisions (Ryan Walker, 2026-12-02)

| # | Question | Decision |
|---|---|---|
| D1 | How are routes protected? | **A router wrapper plus one error handler.** `wrapAsyncRouter(express.Router())` in each of the 12 route files sends a rejected handler to `next(err)`; `errorHandler`, the app's last middleware, returns the generic 500 and logs `err.message` only. It covers future handlers, with one line per route file, not per route |
| D2 | What does the process do on a stray `unhandledRejection` / `uncaughtException`? | **Log a rejection and keep serving; log an exception and `exit(1)`** (the state is unknown; Passenger starts a new process) |
| D3 | `GET /populateData`? | **`devOnly`** (403 in production, like the catalog routes), and it answers `201 { message, created: 100 }` |

## Changes

1. `src/middleware/asyncErrors.js` (new): `wrapHandler`, `wrapAsyncRouter`, `errorHandler`, `installProcessHandlers`.
   - Error middleware (4 parameters) and sub-routers are passed through unwrapped. A sync handler's return value is unchanged.
   - `errorHandler`: a library 4xx (e.g. malformed JSON from `express.json()`, `status: 400`) keeps its status with `{ message: <HTTP status text> }`; anything else is `500 { message: 'Internal server error' }`. If headers were already sent, it calls `next(err)` so Express closes the connection.
2. The 12 `src/route/*.js` files: `wrapAsyncRouter(express.Router())`.
3. `src/app.js`: `app.use(errorHandler)` last. `src/server.js`: `installProcessHandlers()` at startup.
4. `web.js`: `/populateData` gets `devOnly`; `handleDataPopulation` responds 201.
5. `assistantController.parseConversation`: 403/404 from `privacyService` keep their message; anything else is the generic 500.

**Visible changes besides the fix:** malformed JSON now returns `400 { message: 'Bad Request' }` (JSON) instead of Express's HTML error page; a multer error (e.g. a file over 5 MB) returns the generic JSON 500 instead of the HTML one; `/populateData` is 403 in production.

## Tests

- `test/asyncErrors.test.js` (unit): the wrapper (rejection → `next`, resolve, sync, error middleware/router passthrough, arrays and `use()` through a real router), `errorHandler` (500 without details and logs no SQL, 4xx kept, headers already sent), process handlers (rejection logs and keeps running, exception exits 1).
- `test/asyncErrors.http.test.js` (stubbed DB): `/Translator`, `getTranscripts`, `/populateData` and `parseConversation` failing → generic 500, no error text, `/api/health` still answers (AC1). The normal 200s, `parseConversation`'s 403/404, `/populateData` 201 and 403 in production, malformed JSON 400 (AC2). Three of these fail with the wrapper disabled.
- `generateTranscript` has no HTTP test: it needs the local Whisper/ffmpeg setup. The router wrapper covers it like every other route.

## Not fixed here (found while checking)

- `getTranscriptsByUserAccountId` includes the other participants' `email` in `GET /api/v1/getTranscripts/:userId` (same class as D6KELE-77/123).
- `handleGenerateTranscript` calls `storeTranscript(...)` without `await`, so a failed save is a stray rejection: now logged by D2 instead of ending the process, but the transcript is silently not saved.
