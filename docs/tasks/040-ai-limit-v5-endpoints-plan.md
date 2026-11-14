# Task 040 plan — Apply the per-user daily AI limit to the AI Assistant and translator

Status: **approved 2026-11-09 (Brock Stoller), D1–D7 as recommended.** Implemented; see the PR for what was run. D6 resolved: `AIAssistantProvider` is inside `LanguageProvider`, so the context calls `useLanguage()` and no new message field was needed.

Jira D6KELE-65 (Epic D6KELE-2). Branch `task/040-ai-limit-v5-endpoints` from `main` (ade80f1). Number 040 was free on origin (task branches and `docs/tasks/`) on 2026-11-09; highest taken was 039.

Refs: `docs/api.md` → "AI rate limiting", `docs/research/llm-options.md` §7 D1/D5/D6, task 026 plan D8/D9 (PR #31, merged).

## Findings

1. **Limiter exists** (`src/Service/tutorLimits.js`): `checkAiAllowance(userId, 'other')` returns `null` or `{ retryAfterSeconds, limit }`. `recordActivity(userId, { aiOtherCalls: 1 })` is the single writer. Tutor start already uses both (`tutorService.js:240, 271`).
2. **Identity.** `/api` is behind `requireAuthExceptPublic`, so `req.user.id` is set on all three routes. The assistant routes also use `self('body.userId')`, which already 403s when `body.userId` isn't the session user. The new code reads only `req.user.id`.
3. **`POST /api/v1/ai-assistant/chat`** (`aiAssistantController.chatWithAssistant`): one request makes 1–3 Gemini calls (`classifyTextIntents`, optionally `extractCriteria` / `extractTargetUserName` / `shouldCheckPronunciation`, then the reply or the MCP tool's own Gemini call). `classifyTextIntents`, `extractCriteria`, `extractTargetUserName` and `shouldCheckPronunciation` **swallow their own errors** and return defaults. So "the Gemini call failed" is only visible when the final reply call throws (→ 500/503 in the existing `catch`).
4. **`POST /api/v1/translate`** (`translateController.translate`): one Gemini call. Today a Google quota error returns `429 { error }` (no `code`).
5. **`POST /api/v1/ai-assistant/parse/:chatId`** (`assistantController.parseConversation`): **does not call Gemini.** It checks access, loads messages, and returns an empty `data` (`// ... call AI here ...`). So it gets **no** limit in this task (the ticket says "if it calls Gemini (check first)"). Whoever wires a real AI call there must add the limit then. I'll note this in `api.md`.
6. **Frontend.** `Translator.tsx` shows `err.response?.data?.error || err.message`. The assistant (`AIAssistantContext.tsx`, `errorToAssistantText`) turns errors into an assistant chat bubble, read from `response.data.error`. It's not translated and not a React component, so it can't call `useLanguage()` directly. `AIAssistant.tsx` only renders the messages. The tutor frontend has no `RATE_LIMITED` handling yet, so there's nothing to reuse.
7. Other uses of `aiOtherCalls`: none besides the model, the writer's column list and tutor start. No dashboard code reads it, so recording it from the new endpoints has no side effect.

## Decisions (please confirm; recommendation first)

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | What counts as "one call" on the assistant | (a) **One per successful `/chat` request**, whatever the number of internal Gemini calls (classify + reply). (b) One per Gemini call | **(a).** It matches the ticket ("record `aiOtherCalls: 1`" per endpoint call) and the user's mental model. The cost is that the real Gemini usage is 2–3× the counter; D5 can be revisited with measurements (api.md already says to) |
| D2 | Where the check lives | (a) **A small route middleware** `requireAiAllowance('other')` in `src/middleware/aiLimit.js`, placed after `self(...)`/multer and before the controller. (b) Inline in each controller | **(a).** One 429 body, one place; the controllers stay focused. Trade-off: an over-limit user gets 429 before a 400 for a malformed body, which is harmless. Ordering for the assistant: `memoryUpload → self → aiLimit → controller`, so the audio is parsed (it's in memory) but Gemini isn't called |
| D3 | Recording the call | A helper `recordAiOtherCall(userId)` in `tutorLimits.js`: `recordActivity(userId, { aiOtherCalls: 1 })` in `try/catch`, logs and swallows on error (non-fatal, as in 026 D9). Called by the controller right before `res.json` on success | Keep, as described. It is outside a DB transaction because these endpoints have none |
| D4 | The 429 body | `429 { code: 'RATE_LIMITED', scope: 'user', message, retryAfterSeconds }` + `Retry-After`, same as the tutor. `message` is English (like the tutor's); the frontend builds the bilingual text from `retryAfterSeconds`. The helper `sendRateLimited(res, limited)` also fixes the one copy of the body | Keep. Not changing the existing translate quota error (`429 { error }`, from Google). The frontend tells them apart by `code === 'RATE_LIMITED'` |
| D5 | Missing `GEMINI_API_KEY` | The existing 503 stays. With the middleware, an unconfigured server would still read MySQL first and could 429 before the 503. | Accept; tests set a fake key. Alternatively order the 503 first — I don't think it's worth the code |
| D6 | Frontend time format | A tiny pure helper `formatRetryAfter(seconds, t)` in `src/app/utils/aiLimit.ts` → "3 hours 20 minutes" / "3시간 20분" (minutes only below 1 h; "less than a minute" below 60 s). Shared by `Translator.tsx` and `AIAssistant`. Error text for the assistant bubble is built where `t` is available: `errorToAssistantText` returns a `{ kind: 'rateLimited', retryAfterSeconds }` marker that the context turns into a bubble field (`rateLimitedSeconds`), and `AIAssistant.tsx` renders the bilingual sentence | See open point below |
| D7 | Concurrency | Two simultaneous requests can pass the check and go one over (documented in api.md, 026 D9). No lock | Keep |

**Open point for the team:** D6's marker approach changes the shape of `AIMessage` (adds an optional field). The alternative is to store a pre-translated string in the context (it can import `useLanguage` — it is a provider under the language provider? **to verify in step 6**). If the context can call `useLanguage()`, I'll do that instead and skip the new field.

## Changes

### Backend
- `src/Service/tutorLimits.js`: add `recordAiOtherCall(userId)` (D3) and `rateLimitedBody({ retryAfterSeconds })` (pure; D4).
- `src/middleware/aiLimit.js` (new): `requireAiAllowance(kind)` → reads `req.user.id`, calls `checkAiAllowance`, on a limit sets `Retry-After` and sends the body; on a DB error calls `next(err)` (fails closed → 500, not an unlimited AI call).
- `src/route/api.js`: add the middleware to `POST /translate` and `POST /ai-assistant/chat` (the ticket's third route, `parse`, is untouched: finding 5).
- `src/Controller/aiAssistantController.js`: call `recordAiOtherCall(req.user.id)` after the reply is built, before `res.json({ reply })`. The 400/503 returns and the `catch` paths don't record.
- `src/Controller/translateController.js`: the same after a non-empty translation; the 502 empty result doesn't record.
- `.env.example`: no change (the variable already exists).

### Frontend
- `src/app/utils/aiLimit.ts` (new): `isAiRateLimited(err)` (axios error with `status 429 && data.code === 'RATE_LIMITED'`) and `formatRetryAfter`.
- `Translator.tsx`: on that 429, show `t("You've reached today's AI limit. Try again in {time}.", '오늘의 AI 사용 한도에 도달했습니다. {time} 후에 다시 시도해 주세요.')`.
- `AIAssistantContext.tsx` / `AIAssistant.tsx`: the same message in the assistant bubble (D6).

### Docs
- `docs/api.md` → "AI rate limiting": list `POST /api/v1/ai-assistant/chat` and `POST /api/v1/translate` as covered; say that `/ai-assistant/parse/:chatId` doesn't call the AI yet and so isn't covered; say that one assistant message counts as one call (D1).

## Tests (same commit as the code)

`test/aiLimitV5.http.test.js` (HTTP, needs `DB_HOST`, modelled on `tutor.http.test.js`; 401 cases need no DB). `GEMINI_API_KEY` is set to a fake value before the dynamic import, and `GenerativeModel.prototype.generateContent` is replaced with `t.mock.method`, so Gemini is never called. For each of `/translate` and `/ai-assistant/chat` (text; plus one audio case for chat):
- **Under:** counter 18 → 200, counter 19.
- **At the limit:** counter 19 → 200, counter 20; the next call → 429.
- **Over:** counter 20 → 429 with `code`, `scope: 'user'`, `retryAfterSeconds` (≤ seconds to local midnight) and `Retry-After`; **Gemini mock not called**; counter unchanged.
- **Failed Gemini call** (mock throws) → the existing error status, counter unchanged.
- **Identity:** a `userId` in the body of another user → 403 (existing guard), and the counter of the session user is the one that changes.
- **Shared bucket:** `POST /api/tutor/sessions` (gateway stubbed) + `/ai-assistant/chat` + `/translate` together reach 20, and the 21st of any of them is 429.
- `parse` returns the same as before at 20 (not limited).
Unit tests (no DB): `rateLimitedBody`, `formatRetryAfter`, `isAiRateLimited`, and `requireAiAllowance` with a stubbed `checkAiAllowance` (allowed, limited, error).

## Verification to run

`cd GG/Backend && npm run verify && npm run lint`; `cd GG/Frontend && npm run lint && npm run verify`. HTTP tests need a bootstrapped MySQL (`docker compose up -d db`, `docs/development.md`); if it can't run I'll say so. UI check in English and Korean at 360 px, with `AI_DAILY_OTHER_CALLS=2` locally. No migration (the column exists).

## Risks and things I'm not changing

- The translator being used per selection may burn the 20/day quickly (the ticket's open point). Not exempted in code; raise with the team if testing shows it.
- Pre-existing, out of scope, to report: the assistant keeps conversations in an in-memory `Map` (breaks "no correctness-critical in-memory state" on multi-process Passenger); `body.userId` is still read by the other assistant endpoints; `src/Controller` vs `src/route` imports use `../controller` (works on macOS, may not on Linux).
- The untracked files in the working tree (`scripts/tutor-eval.mjs`, `docs/tasks/022-tutor-eval*`, …) belong to another task and are not part of this branch.
