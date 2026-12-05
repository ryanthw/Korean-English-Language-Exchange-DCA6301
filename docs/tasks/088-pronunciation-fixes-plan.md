# Task 088: AI Assistant pronunciation help fixes (D6KELE-125)

Jira: [D6KELE-125](https://dca-6301.atlassian.net/browse/D6KELE-125) (Bug). Found in the AI review on 2026-12-05. Inherited v5 code.

## Problems

1. `mcp/tools/pronunciation.js` hardcoded `gemini-2.5-flash-lite`, which a key from a new Google project can't use (404; `docs/research/llm-options.md`).
2. Every reply started with "Output the following to the user, word for word:", text meant for a model.
3. `parseFloat` never throws, so a non-numeric score showed as "NaN out of 10" and an insert of NaN into the NOT NULL column failed unnoticed.
4. **Found while fixing:** in production the MCP server is off, and the in-process fallback for this tool only returned an error, so pronunciation help never worked on the live site ("Sorry! I encountered an error…").

## Change

- `pronunciation.js`: model from `GEMINI_MODEL` (default `gemini-3.5-flash-lite`, as in `.env.example`), read per call. `parseRating` accepts only a number from 1 to 10. Only a valid score is saved (rounded; the column is INTEGER), and the save is awaited. `formatPronunciationReply` builds the user's reply. Errors return a plain message, not the raw error object. The model and rating saver can be injected for tests.
- `aiAssistantController.formatToolResponse` uses `formatPronunciationReply`.
- `mcp/client.js`: when the MCP server is off, the tool runs in process, like partnerMatching and scheduleMeeting.

## Decisions (Ryan Walker, ticket owner, 2026-12-05)

1. **Run the tool in process in production** (option a), so pronunciation help works on the live site. A voice request for feedback makes 2 more Gemini calls with the clip, still counted as 1 AI call. The clip already went to Gemini for the intent check.
2. Moving the tool into `llmGateway` stays in D6KELE-122 (deferred).

## Tests

- `test/pronunciation.test.js` (no Gemini, no MySQL): model choice, `parseRating`, the reply text, what is saved, the error result. All 10 fail on the old code.
- Manual, production settings (`NODE_ENV=production`, MCP off), real Gemini and a `say`-generated Korean clip: in-process call succeeded in 4.0 s, score parsed, clean reply.

## Deploy impact

Pronunciation help becomes active on the live site. Smoke test: a voice message asking for pronunciation feedback gets a score and feedback. No migration, env var or dependency change.
