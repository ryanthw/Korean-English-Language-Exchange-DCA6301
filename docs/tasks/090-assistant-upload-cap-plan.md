# Task 090: 10 MB limit for the AI Assistant's voice clip (D6KELE-127)

Jira: [D6KELE-127](https://dca-6301.atlassian.net/browse/D6KELE-127) (Bug). Found in the AI review on 2026-12-05. Inherited v5 code. **Stacked on task 089 (PR #99)**: it adds to `utils/aiErrors.ts`. Merge #99 first.

## Problem

`POST /api/v1/ai-assistant/chat` accepted audio/video up to **100 MB, held in memory** (`memoryUpload` in `route/api.js`). On shared Plesk hosting a few such uploads can exhaust the Node process, and Gemini takes only about 20 MB of inline data per request anyway (the clip is sent base64, about a third larger, up to three times per message). Over the limit, or with a wrong file type, the request ended as a generic 500. The UI has no recording time limit.

## Change

- New `src/middleware/assistantUpload.js`: in-memory, one file, **10 MB** (`ASSISTANT_AUDIO_MAX_BYTES`), audio/video only. Over the limit → 413 `FILE_TOO_LARGE`; not audio → 400 `INVALID_FILE_TYPE`; another multer problem (a second file, another field) → 400 `INVALID_UPLOAD`. Bodies are `{ code, error }` with user-safe text, like the other v5 assistant errors (task 089).
- `route/api.js`: the chat route uses it; `memoryUpload` (its only user) is removed.
- Frontend `utils/aiErrors.ts`: bilingual messages for 413 and the two 400 codes.

## Other upload routes (checked, not changed)

- `POST /api/v1/upload-recording` (`upload`, **disk** storage, webm, 100 MB): call recordings, not held in memory.
- `uploadRoutes.js` `/profile`, `/team`, `/postcard`: images, with their own multer config.

## Decisions

- Ticket owner (Ryan Walker, 2026-12-05): fix before the final release, about 10 MB.
- Implementation choices, listed for review: the 400 codes `INVALID_FILE_TYPE` / `INVALID_UPLOAD`. The Korean copy is a draft for Dr. Kim's review.

## Tests

- `GG/Backend/test/assistantUpload.http.test.js` (no MySQL, no Gemini): within, at, and over the limit; wrong type; a second file / another field; text only; the route uses the middleware.
- `GG/Frontend/src/app/utils/aiErrors.test.ts`: the 413 and 400 messages in EN and KO.
- Manual with curl against the real route (scratch backend): 11 MB → 413, 50 KB → reaches the controller, PNG → 400.

## Deploy impact

None for the runbook: no migration, env var or dependency change.
