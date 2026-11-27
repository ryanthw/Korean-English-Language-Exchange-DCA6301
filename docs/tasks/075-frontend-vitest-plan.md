# Plan: Task 075, Vitest for the frontend and voice helper unit tests (D6KELE-81)

Status: **agent-proposed. The ticket owner, Daniel Lim, approved the plan and D1–D5 (all as recommended) on 2026-11-27, which confirmed D1, the team's agreement to add `vitest`. Implemented and verified locally. Waiting for the CI run on the PR.**

Task: [075-frontend-vitest.md](075-frontend-vitest.md) · Jira: [D6KELE-81](https://dca-6301.atlassian.net/browse/D6KELE-81)

## Findings

- **Tooling:** Vite is pinned at `6.3.5`, CI and local Node are 22, and the frontend pins exact dependency versions.
  - `vitest@5.x` needs `vite ^6.4`, so it **doesn't fit** without a Vite upgrade.
  - `vitest@4.1.12` (latest 4.x) accepts `vite ^6.0.0`, so it fits.
  - `3.2.7` also fits, but it's a major version behind.
- **CI** (`.github/workflows/ci.yml`, `frontend` job): runs `npm ci --legacy-peer-deps`, `lint`, `typecheck` (`continue-on-error`, because of the v5 baseline) and `build`. It doesn't run `npm run verify`, so a test step has to be added explicitly.
- **`npm run verify`** is `build && typecheck`. `typecheck` fails on the existing 63 baseline errors, so with `verify = build && typecheck && test` the tests would **never run** locally (`&&` stops at typecheck). AC1 requires that `verify` "runs the unit tests and fails if one fails", so the order matters (D3).
- **The two modules are pure.**
  - `voiceUtils.ts` has no imports.
  - `voiceState.ts` has one `import type` from `@/lib/voice`, which is erased at compile time.
  - Neither needs a DOM, so the `node` environment is enough (no jsdom).
- **tsconfig** includes all of `src`, so test files are typechecked too. They import `describe`/`it`/`expect` from `vitest` explicitly, so they don't need global types or any ESLint changes. `vite build` only bundles what the app imports, so tests never reach `build/`.
- `docs/development.md` → "Writing tests" says "Frontend: there's no test runner yet… Adding a runner (Vitest) is a separate follow-up task." This task replaces that paragraph.
- Other pure frontend helpers already have test cases written down for "once Vitest is added". For example, `docs/tasks/012-streak-card-plan.md` lists cases for `streak.ts`, and tasks 004, 008, 013 and 019 do the same. They're **not** in this ticket (see D5).

## Decisions (ticket owner, 2026-11-27: all as recommended)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Team agreement** to add `vitest` (the ticket's gate) | (a) The ticket owner confirms the team agreed. I record it here and in a Jira comment. (b) Post the proposal on Jira or in the team channel first and wait | **(a) if the team has already agreed. Otherwise (b).** I won't add the dependency until this is confirmed |
| D2 | Version | (a) `vitest@4.1.12`, pinned exact. (b) `3.2.7`. (c) `5.x` together with a Vite upgrade to ≥ 6.4 | **(a)**. It's current and fits the pinned Vite. (c) widens the change for no benefit in this ticket |
| D3 | Script order, so tests run despite the typecheck baseline | (a) `"test": "vitest run"` and `"verify": "npm run build && npm run test && npm run typecheck"`, so tests run before the known-failing typecheck. (b) Keep the order and accept that tests don't run locally until the baseline is fixed | **(a)**. It meets AC1 today, and `verify` still fails overall on type errors as it does now |
| D4 | CI | (a) Add a **blocking** `npm test` step to the `frontend` job (after lint). (b) Non-blocking at first | **(a)**. The ticket says the tests must pass in CI, and they're pure and deterministic |
| D5 | Other existing pure helpers (dashboard `streak.ts`, `upNext.ts`, `activity.ts`, …) | (a) Voice helpers only, as the ticket says, and I open a follow-up ticket for the rest. (b) Add them here | **(a)**. It keeps the diff to the ticket. I'll list the candidate files in the follow-up |

## Design

- `GG/Frontend/package.json`: `devDependencies.vitest = "4.1.12"`. Scripts: `"test": "vitest run"` and the `verify` order from D3. Lockfile updated with `npm install --legacy-peer-deps`, the same flag CI uses.
- `GG/Frontend/vitest.config.ts`: `mergeConfig(viteConfig, defineConfig({ test: { environment: 'node', include: ['src/**/*.test.ts'] } }))`. This reuses the `@` alias from `vite.config.ts`, which stays as it is. I'll check that loading the React and Tailwind plugins in tests is harmless. If it isn't, the fallback is a standalone config that sets only the alias.
- Tests sit next to their modules, as the ticket names them: `src/lib/voice/voiceUtils.test.ts` and `src/app/components/tutor/voice/voiceState.test.ts`.
- Any test that shows a **real bug** is reported, not fixed silently. Changing voice behavior is outside this ticket, so I'd mark it `it.todo`, note it in the PR and ask.

## Test cases

`voiceUtils.test.ts`:
- **`speechLangFor`:**
  - `Korean`, `korean`, `ko`, `ko-KR`, `한국어` and a padded `' Korean '` → `ko-KR`.
  - `English`, `en`, `en-US`, `영어` → `en-US`.
  - `''`, `null`, `undefined`, `Japanese` → `null`.
- **`mapRecognitionError`:**
  - `not-allowed` and `service-not-allowed` → `permission-denied`.
  - `no-speech`, `audio-capture` and `aborted` each map to themselves.
  - `language-not-supported` → `unsupported`.
  - `network` and an unknown code → `network`.
- **`splitSentences`:**
  - English sentences split at `. ! ?`.
  - Korean sentences ending in `.` / `?` / `요.`.
  - Decimals: `3.5` stays whole.
  - Closing quotes and brackets stay with their sentence (`"Hi."`, `(yes!)`).
  - Repeated terminators: `Really?!`, `...`.
  - Line breaks split.
  - No punctuation → one piece.
  - A short piece (< 20) merges with the next one, and a short final piece merges back.
  - More than 200 characters splits at the last comma, else the last space, else a hard cut, and every piece is ≤ 200.
  - Empty, null and whitespace-only input → `[]`.
  - Custom `minLength` / `maxLength`.
- **`pickVoice`:**
  - Windows (Microsoft Heami / Microsoft SunHi Online (Natural)).
  - Edge (Online (Natural) beats local).
  - Mac (Yuna, Yuna (Premium)).
  - iOS (local only, `default` flag).
  - Chrome (Google 한국의).
  - Exact `ko-KR` beats a `ko` prefix.
  - `ko_KR` underscore form.
  - Prefix fallback when no exact match.
  - No matching language → `null`.
  - Ties keep the first voice.
- **`speechDuration`:**
  - Full timestamps.
  - Each fallback: `firstResultAt` for the start, `speechEndAt` / `stoppedAt` for the end.
  - A missing start or end → 0.
  - End before start → 0.
  - Rounding.
- **`joinTranscript`** (small, same file): whitespace joining.

`voiceState.test.ts`:
- **`initialMicState`:** unsupported wins over no-language, then no-language, then ok.
- **`micStateAfterError`:**
  - `unsupported`, `permission-denied` and `audio-capture` each block the mic and return a message.
  - `network` once → `networkRetry`, not blocked, count 1.
  - `network` twice → blocked `network`.
  - `network`, then success (`micStateAfterSuccess`), then `network` → `networkRetry` again (the reset).
  - `no-speech` → `didntCatch`, state unchanged.
  - `aborted` → `micError`.
  - The input state is never mutated.
- **`micStateAfterSuccess`:** returns the same object when the count is 0, and resets it otherwise.
- **`voiceMessageContent`:**
  - `''` and whitespace → `null`.
  - Trims.
  - Exactly 1000 characters is kept.
  - 1001 is cut to 1000.
  - Korean and emoji are counted as characters, not UTF-16 units.
  - Trailing space after the cut is trimmed.
- **`shouldAutoEnableVoice`:** all four boolean combinations.
- **`estimatedSpeechEnd`:** silence subtracts `silenceMs`, tap doesn't.

## Files to change

| File | Change |
|---|---|
| `GG/Frontend/package.json`, `package-lock.json` | `vitest` dev dependency, `test` script, `verify` order |
| `GG/Frontend/vitest.config.ts` | New |
| `GG/Frontend/src/lib/voice/voiceUtils.test.ts` | New |
| `GG/Frontend/src/app/components/tutor/voice/voiceState.test.ts` | New |
| `.github/workflows/ci.yml` | Blocking `npm test` step in `frontend` |
| `docs/development.md` | Verify table row for frontend tests, and "Writing tests" → Frontend paragraph (Vitest, file names, `node` environment, how to run one file) |

No app code changes.

## Implementation steps (after approval)

1. Add the dependency, config, scripts and the `voiceUtils` tests in one commit. The config and the tests that use it ship together, per "Tests ship with the code".
2. Add the `voiceState` tests.
3. Add the CI step and the docs.

## Verification

- `npm test` passes. I'll also make one test fail on purpose to confirm both `npm test` and `npm run verify` exit non-zero, then revert it.
- `npm run lint` passes. `npm run verify` builds, runs the tests, and shows no new type errors compared with `main`.
- `npm ls vitest` shows the single pinned version, and `npm ci --legacy-peer-deps` works from the new lockfile.
- `build/` contains no test code (grep for `describe(`).
- CI: the PR's run shows the new step passing.

## Risks

- **Lockfile churn:** Vitest brings its own transitive dependencies. They're dev-only and don't affect the production bundle or Plesk, and `npm ci` in CI checks the lockfile.
- **Vite upgrade later:** moving to Vite ≥ 6.4 or 7 later is compatible with Vitest 4.

## Results (2026-11-27)

What changed:
- `package.json`: `vitest` `4.1.12` (exact, dev-only), `"test": "vitest run"`, and `"verify": "npm run build && npm run test && npm run typecheck"` (D3). The lockfile was updated with `--legacy-peer-deps`.
- `vitest.config.ts`: `mergeConfig(vite.config, { test: { environment: 'node', include: ['src/**/*.test.ts'] } })`. Loading the React and Tailwind plugins is harmless here: a run takes about 0.5 s.
- `src/lib/voice/voiceUtils.test.ts` (58 tests) and `src/app/components/tutor/voice/voiceState.test.ts` (23 tests). That's 81 in total, covering every case listed above. No app code changed.
- `.github/workflows/ci.yml`: a blocking `npm test` step after lint (D4).
- `docs/development.md`: the verify-table rows and the "Writing tests" → Frontend paragraph.
- D5: follow-up **[D6KELE-111](https://dca-6301.atlassian.net/browse/D6KELE-111)** (Task, linked to D6KELE-81) lists the remaining pure helpers.

Verification:
- `npm test`: 2 files, 81 passed, about 0.5 s.
- **Failure check:** one assertion was broken on purpose. `npm test` exited 1, and `npm run verify` stopped at the test step ("1 failed | 80 passed") without reaching `tsc`. After reverting, `verify` builds, passes all 81 tests and then reaches `tsc`.
- `npm run lint`: passes, 0 errors and 0 warnings.
- `tsc --noEmit`: 63 errors, an identical list to `main`, so the test files add none.
- `npm ci --legacy-peer-deps` from the new lockfile works: 468 packages, `vitest` 4.1.12, and the tests pass afterwards.
- `build/` contains no test code (grep for `describe(` / `vitest` → 0 files).
- `npm audit`: 20 findings before and after, unchanged. Production-only: 5, also unchanged. Vitest adds no new advisories.
- **No bugs found:** every helper behaved as its doc comment says, so no `it.todo` was needed.
- **Not yet seen:** the CI run (it starts when the PR opens).
