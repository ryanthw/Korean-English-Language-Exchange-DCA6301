# Task 025 — LLM environment and gateway (backend)

| | |
|---|---|
| Source | Jira **D6KELE-8** "Set up the LLM environment and gateway - [Backend]" (Epic D6KELE-2). Description written for D6KELE-25 (2026-10-29) |
| Specs | [research/llm-options.md](../research/llm-options.md) (sections 3, 4, 7, 9), [features/ai-tutor.md](../features/ai-tutor.md) → "LLM Gateway contract", [research/tutor-scenarios.md](../research/tutor-scenarios.md) ("How to use this document" → prompt order, 2.5, 2.6, 5.3, G3/G11/G12), [security.md](../security.md) → "AI and voice privacy", [architecture.md](../architecture.md), [api.md](../api.md) |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: Ryan Walker, Brock Stoller |
| Branch | `task/025-llm-gateway` |
| Plan | [025-llm-gateway-plan.md](025-llm-gateway-plan.md) |
| Depends on | D6KELE-25 (research, merged). D6KELE-27 (Brock; confirms 3.5 Flash-Lite meets ≤ 3 s and gives valid JSON in Korean and English). Open decisions D1 and D4 in llm-options.md section 7 |
| Unblocks | D6KELE-12 (tutor backend), D6KELE-32 (corrections, vocabulary, summary) |

## Why

D6KELE-25 chose Gemini's free tier with `gemini-3.5-flash-lite` (primary) and `gemini-3.1-flash-lite` (fallback). Before the tutor can be built, it needs keys for every environment and one module, `src/Service/llmGateway.js`, that is the only code that calls Gemini. That module also has to handle the free tier's quota errors.

## Scope

**In scope**

1. **Google projects and keys**
   - Production: one Google AI Studio project, owned by a team account or Dr. Kim (agree on the owner first). Its key is set as a Plesk env var. This also covers the key rotation security.md requires.
   - Development: each developer uses their **own** project and key in their local `.env`.
   - Record the project's free-tier numbers from https://aistudio.google.com/rate-limit, with the date, in llm-options.md section 9.
2. **Env:** `.env.example` documents `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and the new `GEMINI_FALLBACK_MODEL` (default `gemini-3.1-flash-lite`). Set `GEMINI_MODEL` on Plesk too.
3. **SDK:** add `@google/genai`. Only `llmGateway.js` imports it. The v5 callers stay on `@google/generative-ai`.
4. **Gateway API**
   - `generateTutorTurn({ systemPrompt, targetLanguage, level, nativeLanguage, history, contextSummary, summarizeOlder, inputMode, userText })` → `{ reply, correctedText, feedback, newVocabulary, contextSummary, tokenCount, model }`.
   - `generateSessionSummary({ … })` → the recap JSON (tutor-scenarios.md section 5).
   - Prompt order: system instruction, then the summary, then the last 12 turns, then the user turn.
5. **Structured output:** a JSON schema built from zod (`zod-to-json-schema`). Validate the response with zod. On a parse or validation failure, retry once, then 503 `AI_UNAVAILABLE`. Timeout about 10 s.
6. **429 handling** (llm-options.md section 4):
   - per-minute: one short retry, then the fallback model;
   - per-day on the primary: the fallback model;
   - everything used up: 429 `RATE_LIMITED` with `retryAfterSeconds`.
   - Return the model that answered and the token count.
7. **Spec updates** for the model, the fallback, the SDK and the 429 mapping (architecture.md, ai-tutor.md, api.md).

**Out of scope:** tutor tables, routes and the per-user limiter (D6KELE-12); saving feedback, vocabulary and the summary (D6KELE-32); UI (D6KELE-15); prompt content (D6KELE-29, done); migrating the v5 Gemini callers.

## Acceptance criteria (from the ticket)

1. `llmGateway.js` is the only file importing `@google/genai`.
2. Unit tests with a **stubbed SDK** (never real Gemini) cover: valid output → parsed result; invalid JSON → one retry, then `AI_UNAVAILABLE`; per-minute 429 → retry, then fallback; per-day 429 → fallback; all models used up → `RATE_LIMITED` with `retryAfterSeconds`; timeout.
3. A test on the SDK call arguments shows that no name, email or profile field is sent, and the learner's text is only in the user turn.
4. `.env.example` documents the new variables. No key is committed. Dev and prod use separate projects.
5. The specs match what was built.
6. BE checks: `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings. The tests ship in the same commit as the code.
