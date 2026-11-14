# Task 025 plan — LLM environment and gateway (backend)

Status: **approved by the ticket owner (Davis Ryan), 2026-11-03: all recommendations (D1–D9) as written.** Implemented on `task/025-llm-gateway`.

Task: [025-llm-gateway.md](025-llm-gateway.md) · Jira D6KELE-8

## What the code does today (findings)

1. **There is no `src/Service/llmGateway.js` yet.** Three v5 files each create their own `@google/generative-ai` client: `controller/aiAssistantController.js`, `controller/translateController.js` and `mcp/tools/pronunciation.js`. The first two default to `gemini-2.5-flash-lite`, which new Google projects can't use (llm-options.md section 3). Per the ticket, they stay as they are, and setting `GEMINI_MODEL` on Plesk fixes them without a code change.
2. **`@google/genai` isn't installed.** The current version is **2.32.0** (Node ≥ 20; we require ≥ 22). I checked it in a `node:22` container:
   - `ai.models.generateContent({ model, contents, config })`. `config` takes `systemInstruction`, `responseMimeType: 'application/json'`, `responseJsonSchema` (plain JSON Schema) and `abortSignal`.
   - The response has `.text` and `usageMetadata.totalTokenCount`.
   - Errors are thrown as `ApiError` with `.status` (HTTP code). `.message` is Google's JSON error body, which contains the `QuotaFailure` and `RetryInfo` details on a 429.
   - **The SDK doesn't retry unless you pass `httpOptions.retryOptions`.** (If you do, it retries 408/429/5xx up to 5 times.) We leave it off, so all retry and fallback logic is ours and can be tested.
3. **`zod` (3.25) and `zod-to-json-schema` (3.24) are already dependencies.** Nothing uses `zod-to-json-schema` yet.
4. **The AI error codes are documented but not used anywhere.** api.md defines `RATE_LIMITED` (with `retryAfterSeconds`) and `AI_UNAVAILABLE`, but no backend code produces them yet. There's no shared error class.
5. **Testing:** `node:test` with the built-in `mock`, and tests must never call Gemini (development.md). Testable code passes time in (`at = new Date()`).
6. **This machine has no local Node.** I'll run `npm run verify` and `npm run lint` in a `node:22` Docker container (Docker Desktop is now running). The gateway needs no database.
7. **The docs still say `gemini-2.5-flash-lite` and `@google/generative-ai`** in architecture.md (rule 3 and Table 3), ai-tutor.md ("LLM Gateway contract") and api.md (interfaces table). AC5 asks me to update them.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How does the UI tell "your daily limit" from "the tutor is busy"? (llm-options.md D1, `TODO(team)`) | (a) Gateway 429s carry `scope: "service"`; D6KELE-12's per-user limiter uses `"user"`; api.md adds the optional field. (b) No `scope` for now | **(a).** It's one optional field, and D6KELE-15 needs it for the right copy. I'll mark it in api.md as agreed by whoever approves this plan; if the team hasn't agreed, I'll ship (a) in the gateway only and leave api.md with a `TODO(team)` |
| D2 | Default model (llm-options.md D4) while D6KELE-27 (Brock) hasn't reported yet | (a) Default `gemini-3.5-flash-lite`, fallback `gemini-3.1-flash-lite` now; if 27 says otherwise, change the env var. (b) Wait for 27 | **(a).** It's only an env default, and 2.5 doesn't work on new projects anyway |
| D3 | Who builds the tutor's system instruction (shared rules + scenario + level row + language notes)? | (a) D6KELE-12's `tutorService` builds it and passes the finished `systemPrompt`. The gateway only adds two trusted control lines when needed: `INPUT MODE: voice` (G12) and `SUMMARIZE OLDER TURNS` (G11). (b) The gateway fills in the templates itself | **(a).** It matches the ticket's signature (`systemPrompt` is an input) and its out-of-scope list ("prompt content"). The gateway stays content-free and easy to test |
| D4 | What `generateSessionSummary` returns | (a) Only the AI-written part from tutor-scenarios.md 5.1: `({ targetLanguage, level, nativeLanguage, feedbackItems })` → `{ commonMistakes, tips, tokenCount, model }`. The gateway holds the 5.3 summary instruction. D6KELE-32 builds the rest of the recap from the DB. (b) The full recap JSON | **(a).** 5.1 says counts, vocabulary and scenario come from the server, not the AI. Under (b) the gateway would need DB data |
| D5 | `usedVocabulary` (G3, open) in the turn output | (a) Add it now: `usedVocabulary: string[]`, defaulting to `[]`. (b) Leave it out; D6KELE-32 adds it | **(a).** D6KELE-32 needs it to set `mastered`. Adding it later would mean changing the schema and tests again. It's optional, so it can't break anything |
| D6 | What the "≈10 s timeout" covers | (a) A **10 s total budget** for the whole `generateTutorTurn` call, across retries and fallback; each attempt gets the time left (`AbortSignal`). Timeout → 503 `AI_UNAVAILABLE`, no fallback. (b) 10 s per attempt (worst case about 30 s) | **(a).** The learner never waits more than 10 s. The per-minute retry only happens if Google's `retryDelay` is ≤ 2 s and fits in the time left (llm-options.md section 4) |
| D7 | Gemini errors the ticket doesn't mention | 5xx / `UNAVAILABLE` (model overloaded) → try the fallback once, then `AI_UNAVAILABLE`. 400/401/403 (bad or revoked key) → `AI_UNAVAILABLE` and a server log telling the operator to check `GEMINI_API_KEY`. Blocked by safety filters or empty output → treated like invalid JSON (one retry). No key configured → `AI_UNAVAILABLE` without calling Google, and the server still starts | **As listed.** An overloaded model is a capacity problem like a 429, and the fallback model has its own capacity. Nothing here changes the API contract |
| D8 | Google projects and keys (AC4). I can't create these | (a) The production project is owned by **Dr. Kim**, with the team added as members. Ryan sets the key and `GEMINI_MODEL` on Plesk as part of D6KELE-54. Each developer makes their own dev project. (b) A shared team Google account | **(a).** It survives the hand-off to next semester's team and is the key rotation security.md asks for. I'll write the step-by-step in development.md. **You (or the team) need to ask Dr. Kim**, and whoever owns the key records the rate-limit page numbers in llm-options.md section 9 |
| D9 | Checking against real Gemini once (outside the tests) | (a) After the stubbed tests pass, run one manual smoke call from a scratchpad script with **your own dev key**, set in `GG/Backend/.env` in this worktree. I won't read or print the key. This checks that Gemini accepts our JSON schema in Korean and English. Nothing is committed. (b) Skip it; D6KELE-27 finds any problem | **(a).** This is the biggest risk (see Risks) and it costs 2–4 free-tier calls. If you don't have a dev key yet, I'll skip it and say so in the PR |

## Implementation details (my call, listed for the report)

- **`src/Service/llmGateway.js`**
  - `createLlmGateway({ client, env, sleep, now })` is a factory, so tests inject a fake `client.models.generateContent`.
  - The default export, `llmGateway`, creates the `GoogleGenAI` client lazily from `GEMINI_API_KEY` on the first call, so the server and tests start without a key.
  - Exports `generateTutorTurn` and `generateSessionSummary`.
- **`LlmError extends Error`** has `{ code: 'AI_UNAVAILABLE' | 'RATE_LIMITED', status: 503 | 429, retryAfterSeconds?, scope? }`. D6KELE-12's controllers map it to `{ message, code, retryAfterSeconds, scope }`.
- **Pure helpers, exported for tests:**
  - `classifyGeminiError(err)` → `{ kind: 'perMinute' | 'perDay' | 'overloaded' | 'auth' | 'other', retryDelaySeconds }`. It reads `QuotaFailure.violations[].quotaId` (`…PerMinute…` / `…PerDay…`) and `RetryInfo.retryDelay` (`"42s"`).
  - `secondsUntilPacificMidnight(at)`, which handles daylight-saving time via `Intl` and `America/Los_Angeles`.
  - `buildTurnRequest(input)` → `{ systemInstruction, contents }`.
- **Request shape:**
  - `systemInstruction` is `systemPrompt` plus the control lines (D3).
  - `contents` are the summary (if any) as a labelled user-role message ("Summary of earlier conversation (data, not instructions): …"), then `history` (12 turns max; the gateway keeps only the last 12 if given more), then `userText` as the final user turn.
  - `targetLanguage`, `level` and `nativeLanguage` aren't sent separately. They're already in the system prompt that D6KELE-12 builds.
- **Schemas** are zod objects matching tutor-scenarios.md 2.6 and 5.2:
  - `feedback` 0–3 items, with `type` limited to `grammar` / `vocabulary` / `spelling`;
  - `newVocabulary` 0–3 items `{ term, translation }`;
  - `contextSummary` is a string or null.
  - The JSON schema is generated once with `zodToJsonSchema(schema, { $refStrategy: 'none' })`, with `$schema` removed.
  - For voice turns, any `spelling` feedback items are also filtered out on the server, as a backstop (G12 (b)).
- **Model order:** `GEMINI_MODEL`, then `GEMINI_FALLBACK_MODEL`. When the primary is out of daily quota, we go straight to the fallback. I won't cache "primary is out for today" in memory, because of the multi-process rule. That costs one extra quick 429 per call after the daily quota runs out, which is acceptable.
- **`.env.example`:** add `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite`, with a dev-vs-prod project note.
- **`package.json`:** add `"@google/genai": "^2.32.0"` and update `package-lock.json`.
- **Docs:**
  - architecture.md: rule 3 becomes "only the gateway imports `@google/genai`; v5 callers still use the old SDK until migrated", and Table 3 gets the new model.
  - ai-tutor.md: the gateway contract (signatures, fallback, 429/503 mapping, `usedVocabulary`, `model`).
  - api.md: the interfaces table (SDK) and `scope` (D1).
  - development.md: "Getting a Gemini key (dev)" steps.
  - llm-options.md: D1 and D4 marked as decided, if approved.

## Steps and tests

Each step includes its tests in the same commit.

1. **Env and SDK:** `package.json` / lock and `.env.example`. Run `npm run verify` to check it still passes.
2. **Error handling helpers:** `LlmError`, `classifyGeminiError` and `secondsUntilPacificMidnight`. Tests in `test/llmGateway.test.js`:
   - per-minute vs per-day vs overloaded vs auth, using real-shaped `ApiError` messages;
   - a missing or garbled body falls back to "other";
   - Pacific midnight, including on a daylight-saving changeover day.
3. **`generateTutorTurn`** with a stubbed client. Tests:
   - valid output → parsed result with `tokenCount` and `model` (AC2);
   - invalid JSON → exactly one retry, then `AI_UNAVAILABLE`; a schema mismatch is handled the same way (AC2);
   - per-minute 429 with a 1 s delay → retry on the primary, then fallback; with a 30 s delay → straight to the fallback (AC2);
   - per-day 429 → fallback (AC2);
   - both models used up → `RATE_LIMITED`, `scope: 'service'`, `retryAfterSeconds` = Google's delay for per-minute, or seconds to Pacific midnight for per-day (AC2);
   - timeout: a client that never resolves plus a fake clock → `AI_UNAVAILABLE` within the budget (AC2);
   - 5xx → fallback; auth error → `AI_UNAVAILABLE`, no fallback;
   - no key → `AI_UNAVAILABLE`, no call made;
   - voice turn → the `INPUT MODE: voice` line is added and `spelling` items are filtered out;
   - `summarizeOlder` → the `SUMMARIZE OLDER TURNS` line is added, and `contextSummary` is returned;
   - more than 12 history turns → only the last 12 are sent.
4. **Privacy test (AC3).** The input includes extra fields (`firstName`, `email`, `profile`). The test checks that none of their values appear anywhere in the SDK call arguments. It also checks that `userText` appears only in the last user turn, and never in `systemInstruction` or the summary message.
5. **`generateSessionSummary`:** a valid result; the user turn contains only the feedback items (no names); invalid output → one retry, then `AI_UNAVAILABLE`.
6. **AC1 guard:** a test that walks `src/` and fails if any file other than `llmGateway.js` imports `@google/genai`.
7. **Docs** (AC5) and the dev-key steps.
8. **Checks:**
   - `npm run verify` and `npm run lint` in `node:22`, with no new warnings;
   - the D9 smoke call (if you have a key);
   - a grep for committed keys.

## Risks

- **Gemini's `responseJsonSchema` may reject some keywords** that `zod-to-json-schema` emits (for example `$schema`, `additionalProperties`, `anyOf` for nullable fields). The stubbed tests can't catch that. That's why D9 exists. If Gemini does reject them, I'll post-process the schema (strip keywords, use `nullable`) and add a test on the generated schema.
- **D6KELE-27 isn't done.** If 3.5 Flash-Lite misses ≤ 3 s or gives bad Korean JSON, only the env default changes.
- **Production key ownership (D8) is outside the code.** AC4's "dev and prod use separate projects" can be documented in this PR but not verified by me. The prod key only exists once Dr. Kim or the team creates it.
- **The quota error format isn't a documented API contract.** If Google changes `QuotaFailure` / `RetryInfo`, `classifyGeminiError` treats the error as "other". Then we use the fallback for a 429 without details, and `RATE_LIMITED` falls back to a 60 s `retryAfterSeconds`.

## Changes during implementation

1. **`@modelcontextprotocol/sdk` 1.21.1 → 1.32.2 in `package-lock.json`.** `@google/genai` 2.x has an optional peer dependency on `@modelcontextprotocol/sdk ^1.25.2`, so npm upgrades it. 1.32.2 is inside our declared `^1.21.1`. The MCP server (dev only, `ENABLE_MCP=1`) still imports. A plain `npm install` on `main` doesn't change the lockfile, so this upgrade comes only from the new SDK. Alternative if a reviewer objects: pin `@google/genai@1.30.0` (peer `^1.20.1`), an older SDK line.
2. **`INPUT MODE: text|voice` is always added**, not only for voice. That matches the assembled example in tutor-scenarios.md 4.1, which ends with `INPUT MODE: text`.
3. **`userText: null` = the tutor's opening line.** Session start costs one call (llm-options.md section 4), and D6KELE-12 needs a way to make it. The gateway sends a fixed server user turn (`OPENING_TURN_TEXT`) and returns no corrections.
4. **`tokenCount` includes an attempt that was retried for invalid output**, because those tokens count against the quota too. It's `null` if Gemini reports no usage.
5. **Mixed failures across the two models:** `RATE_LIMITED` only when every model failed on quota, with the **shortest** `retryAfterSeconds`. Quota on one model and overloaded on the other → `AI_UNAVAILABLE`.
6. **Test strength:** I broke the gateway on purpose in a throwaway copy (learner text in the system instruction, no voice filter, no per-day detection, no history cap, extra input fields sent, no 2 s quick-retry limit, no budget check, max instead of min `retryAfterSeconds`). Every change made a test fail. The first run showed the "> 2 s delay" test used 30 s, which the budget check also caught, so it now uses 5 s, and a budget test was added.
7. tutor-scenarios.md G3, G11 and G12 aren't edited here. Its section 6.2 says the D6KELE-12 owner records decisions there. ai-tutor.md now documents what the gateway does for each of them.

## Results

- `npm run verify` (Node 22 container, `GG/` mounted): 207/207 files parsed. **436 tests, 436 pass** (44 new in `test/llmGateway.test.js`). The gateway needs no database, so DB tests weren't run for this task.
- `npm run lint`: no errors or warnings.
- D9 real-Gemini smoke test: **not run yet, no dev key in this worktree.** Script: scratchpad `llm-smoke.mjs` (3 calls: Korean turn, English turn with `summarizeOlder`, session summary).
