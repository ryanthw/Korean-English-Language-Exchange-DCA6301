# Task 087: 20 s time budget for the LLM Gateway (D6KELE-124)

Jira: [D6KELE-124](https://dca-6301.atlassian.net/browse/D6KELE-124) (Bug). Found in the AI review on 2026-12-05.

## Problem

`llmGateway.run()` gives each call (tutor turn, session start, recap, journal check) one budget for every attempt, retries and fallback included. It was 10 s. On 2026-11-19 the fallback model took up to about 15 s (task 052 plan), and the fallback runs exactly when the primary's quota is used up, so learners got 503 `AI_UNAVAILABLE` with quota left.

Nothing else needs the short limit: the frontend has no client timeout, no DB transaction is open during the AI call, and the Plesk proxy timeouts are much longer.

## Change

- `TIMEOUT_MS` = 20 000 (was 10 000). Behavior is otherwise the same: a timeout is still 503 `AI_UNAVAILABLE` with no fallback.
- Tests: two existing tests that assumed 10 s now use `TIMEOUT_MS`; new tests pin the 20 s default and show a 12 s attempt still leaves time for the output retry (both fail at 10 s).
- Docs: `api.md`, `features/ai-tutor.md`, `features/writing-journal.md`, `research/llm-options.md`.

## Decisions (Ryan Walker, ticket owner, 2026-12-05)

1. **20 s total for the final release.** Not an env var (no runbook change).
2. **Post-release idea, not done here:** a per-attempt limit (e.g. 15 s within 25 s) so a hung primary falls through to the fallback.

## Deploy impact

None: no migration, env var or dependency change.
