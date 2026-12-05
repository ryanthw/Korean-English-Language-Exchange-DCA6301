# Task 089: user-safe AI Assistant and Translator error messages (D6KELE-126)

Jira: [D6KELE-126](https://dca-6301.atlassian.net/browse/D6KELE-126) (Bug). Found in the AI review on 2026-12-05. Inherited v5 code.

## Problem

- `aiAssistantController` answered a missing, revoked or rate-limited Gemini key with operator instructions ("Add GEMINI_API_KEY to GG/Backend/.env…", "restart the backend", Google URLs), and every assistant endpoint returned the raw `err.message` on a 500.
- `AIAssistantContext.tsx` showed the body's `error` to the user as is, English only. `Translator.tsx` did the same with the translator's messages ("Translation is not configured (GEMINI_API_KEY missing).").

## Change

- **Backend** (v5 `{ error }` bodies kept, statuses unchanged):
  - Assistant: `chatErrorResponse(err)` maps a rejected key → 503 `GEMINI_KEY_REVOKED`, quota → 503 `GEMINI_QUOTA` (existing codes), else 500, all with short plain messages. A missing key → 503 `AI_UNAVAILABLE`. The five history endpoints return a generic 500 message. Loading an unknown chat → 404 (was 500). Operator details go to the server log only.
  - Translator: `translateErrorResponse(err)`, same idea (429 busy, 503 unavailable, 500 "Translation failed.").
- **Frontend**: new `utils/aiErrors.ts` (`assistantErrorText`, `translateErrorText`) picks bilingual text from the status and code only; the server text is never shown. The daily-limit message is unchanged.

## Decisions

- Ticket owner (Ryan Walker, 2026-12-05): fix this before the final release.
- Implementation choices, listed for review: the translator is included because it had the same bug (a few lines); quota stays a 503 `GEMINI_QUOTA` (changing it to 429 would show the daily-limit message, and moving to the gateway's codes is D6KELE-122); 500s get no `code`, as v5 had none.
- The Korean copy is a draft for Dr. Kim's review.

## Tests

- `GG/Backend/test/aiErrorCopy.test.js` (no Gemini, no MySQL): the mappers, the missing-key paths, a DB error on the history endpoint, the 404. 8 of the 9 fail on the old code.
- `GG/Frontend/src/app/utils/aiErrors.test.ts`: never shows server text (EN and KO), the status/code mapping, the daily-limit message.

## Deploy impact

None: no migration, env var or dependency change.
