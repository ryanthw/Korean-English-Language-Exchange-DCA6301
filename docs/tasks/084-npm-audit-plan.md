# Plan: Task 084, triage the npm audit findings (D6KELE-71)

**Status:** decisions made by the ticket owner (Ryan Walker), 2026-12-02. Branch `task/084-npm-audit`. 084 was free: 083 is now the renumbered chat privacy task (#87).

## Decisions

- **A1 (scope):** **same-major updates only.** There's one deploy left and no time to roll back a major upgrade, most remaining findings aren't reachable, and GT Plesk adds its own protections. Every finding that needs a major upgrade is **accepted** with the reason below.
- **A2 (zod):** accept, with **no follow-up ticket**.
- **A3:** no follow-up tickets for the accepted findings.
- The deploy runbook (D6KELE-115) has the dependency notes:
  - NPM install is required;
  - the expected audit summary after install;
  - smoke-test paths;
  - a rollback note.

## What changed

### Backend (`GG/Backend`)

- `npm audit fix` without `--force`: in-range lockfile updates (e.g. `@babel/traverse`, `sequelize` 6.x, `ws`, `lodash`, `validator`, `path-to-regexp`, `braces`, `cross-spawn`, `fast-uri`).
- `express` 4.17.1 → **4.22.3** and `body-parser` 1.19.0 → **1.20.9**. Both were pinned to exact old versions, so `audit fix` couldn't move them. They stay pinned exactly, matching the file's style. This also brings in patched `qs`, `path-to-regexp`, `send`, `serve-static` and `cookie`.

### Frontend (`GG/Frontend`, build time plus the browser bundle)

- `react-router` 7.13.0 → **7.18.7**, `vite` 6.3.5 → **6.4.6** (both exact pins), and `axios` ^1.7.9 → **^1.22.0**.
- After those bumps, `npm audit fix` without `--force` updated the rest. Before the bumps, `npm audit fix` crashed with `Cannot read properties of null (reading 'edgesOut')`, an npm 11.5.1 internal error.

## Results

| | Before | After |
|---|---|---|
| Backend `npm audit --omit=dev` | 36 (4 low, 7 moderate, 21 high, 4 critical) | **12** (1 low, 3 moderate, 7 high, 1 critical) |
| Backend `npm audit` | 41 (4 low, 11 moderate, 22 high, 4 critical) | **17** (1 low, 8 moderate, 7 high, 1 critical) |
| Frontend `npm audit` | 21 (1 low, 10 moderate, 8 high, 2 critical) | **1** (1 high) |

The ticket's 48 came from the Plesk install on 2026-11-04; that list has grown and shifted since then.

## Critical and high findings: dispositions

### Backend

| Package | How it's pulled in | Reachable in production? | Disposition |
|---|---|---|---|
| `@babel/traverse` (critical), `@babel/plugin-transform-modules-systemjs` | `@babel/core`/`preset-env` (listed in `dependencies`) | No. Babel runs only for `npm start` (babel-node); production runs `app.cjs` → `src/server.js` with plain Node | **Fixed** (in range) |
| `cross-spawn` (critical) | MCP SDK, eslint, sequelize-cli | No. The flaw is Windows-only, and the server is Linux | **Fixed** (in range) |
| `sequelize` (critical: SQL injection via JSON column casts) | direct | Yes, we use JSON columns | **Fixed** (6.x in range) |
| `express`, `body-parser`, `qs`, `path-to-regexp` | direct | Yes: every request | **Fixed** (4.22.3 / 1.20.9) |
| `ws`, `lodash`, `validator`, `braces`, `brace-expansion`, `minimatch`, `picomatch`, `browserslist`, `fast-uri` | transitive | Partly (ws through @google/genai, validator through sequelize) | **Fixed** (in range) |
| `mysql2` 2.3.0 (critical: RCE, code injection, prototype pollution, auth downgrade) | direct | Not by users. Each one needs a malicious or impersonated MySQL server, or attacker-controlled connection options. Our DB is the trusted one on the same host, and the options come from the panel env | **Accepted** (fix is 3.x, a major; A1) |
| `multer` 1.4.3, `busboy`, `dicer` (DoS on multipart parsing) | direct | Any registered user (registration is public): every upload route is behind `requireAuth`, which runs before multer | **Accepted** (fix is multer 2.x, a major; A1) |
| `zod` 3.x (memory exhaustion on oversized constrained collections) | direct | Bounded: JSON bodies are capped at Express's default 100 KB before zod sees them, and the gateway's LLM output is size-limited | **Accepted** (fix is zod 4, which breaks the API and drops zod-to-json-schema support; A2) |
| `nodemon`, `semver`, `simple-update-notifier` | `nodemon` (listed in `dependencies`) | No. Only `npm start` uses it | **Accepted** (fix is nodemon 3, a major; A1) |

### Frontend

| Package | Reachable? | Disposition |
|---|---|---|
| `react-router` (high), `axios` + `form-data`/`follow-redirects` (high/moderate) | In the browser bundle | **Fixed** (same major) |
| `vite`, `postcss`, `nanoid`, `source-map-js`, `browserslist`, `cross-spawn` (critical) | Build and dev server only | **Fixed** (in range) |
| `tar` (high) | Comes through `@tailwindcss/oxide` (Tailwind 4.1.12, pinned exactly), at install time only. Never in the bundle or on the server | **Accepted**. `audit fix` can't move it without a Tailwind upgrade |

## Verification

- **Backend:**
  - `npm run verify`: 664 pass, 0 fail. `npm run lint`: clean.
  - Full `TZ=UTC DB_HOST=127.0.0.1 DB_NAME=lm_fresh_060 npm test`: 916 of 918. The 2 failures are in `tutor.http.test.js` (scenario list and start), the known tutorScenarios cross-file race. The file passes on its own, 66/66 three times in a row.
- **Frontend:**
  - `npm run lint`: clean.
  - `npm run verify`: the build and the vitest tests pass.
  - `npm run typecheck` reports **63 errors, the same 63 as on `main`** (same file, line and code). Only axios's printed type name changed, so nothing new.
- **Not run:** a browser smoke test of the frontend, and CI's MySQL job (it runs on the PR). D6KELE-115's smoke test covers login, upload, deep-link refresh and JSON POSTs after the deploy.
