# Task 075: Add vitest to the frontend and unit-test the voice helpers (D6KELE-81)

**Jira:** [D6KELE-81](https://dca-6301.atlassian.net/browse/D6KELE-81) (Task, Frontend/Test) · **Owner:** Daniel Lim · **Reporter:** Ryan Walker · **Refs:** D6KELE-20 (task 033 plan D2), D6KELE-31 (task 037 plan D12) · **Specs:** `docs/development.md` → "Writing tests"

This file copies the Jira ticket so the repo has the scope. Jira is the source if they ever disagree.

**Why:** the frontend has no unit-test runner (`npm run verify` = build + typecheck). D6KELE-20 and D6KELE-31 kept their logic in pure files so it could be tested, but checked it only with throwaway scripts. This was deferred from PRs #39/#46 on 2026-11-14 so the `vitest` decision didn't block the voice feature.

**Team decision needed first:** agree to add `vitest` as a frontend dev dependency (free, dev-only, no runtime impact).

## In scope (if agreed)

- `vitest` dev dependency and config. `npm run verify` runs it, and CI picks it up.
- `src/lib/voice/voiceUtils.test.ts`: `speechLangFor`, `mapRecognitionError` (every code), `splitSentences` (Korean, English, decimals, quotes, no punctuation, > 200 chars), `pickVoice` (Windows/Edge/Mac/iOS-style voice lists), `speechDuration` fallbacks.
- `src/app/components/tutor/voice/voiceState.test.ts`: `initialMicState`, `micStateAfterError` (network once/twice, reset after success), `voiceMessageContent` (empty, trim, 1000-char cut), `shouldAutoEnableVoice`, `estimatedSpeechEnd`.
- `docs/development.md` → "Writing tests": add the frontend row.

## Out of scope

Component/DOM tests, end-to-end browser tests.

## Acceptance criteria

1. `cd GG/Frontend && npm run verify` runs the unit tests and fails if one fails.
2. The tests above pass in CI.
3. **[FE checks]** `npm run lint` passes; no new type errors.
