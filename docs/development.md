# Development Environment and Verification

Full first-time install (Whisper, Agora, Gemini keys, troubleshooting): [`/Install_Guide.md`](../Install_Guide.md). This page is the short path plus how to **verify** a change.

## Prerequisites

- Node.js **22** (`GG/Backend/.node-version`), npm
- MySQL 8. Either a local install, or Docker: `docker compose up -d db` from the repo root (utf8mb4, root with an empty password, port 3306).
- Optional: Gemini API key (AI features), Agora App ID (video), Python 3 + FFmpeg (call transcripts)

## First-time setup

```bash
# 1. Database
docker compose up -d db                       # or create schema `languageexchangematchmaker` in your own MySQL

# 2. Backend
cd GG/Backend
cp .env.example .env                          # fill in DB_*, SESSION_SECRET, optional GEMINI/AGORA keys
npm install
# Bootstrap the schema + sample data, THEN apply newer migrations (see "Known issues"):
mysql -u root languageexchangematchmaker < ../../database-import-all-in-one.sql
#   (Docker: docker exec -i korean-english-language-exchange-dca6301-db-1 mysql -uroot languageexchangematchmaker < ../../database-import-all-in-one.sql)
npm run migrate

# 3. Frontend
cd ../Frontend
npm install --legacy-peer-deps
```

## Run (two terminals)

| Terminal | Command | URL |
|---|---|---|
| Backend | `cd GG/Backend && npm start` (nodemon + babel-node) | http://localhost:8080 (`/api/health`, `/api/db-health`) |
| Frontend | `cd GG/Frontend && npm run dev` | http://localhost:5173 (proxies `/api` and `/uploads` to :8080) |

`GG/socket` (Socket.io) is **not** needed. Chat uses HTTP polling.

**Testing with two accounts:** the login cookie is shared by every tab in a browser profile, so logging in as B in a second tab makes the first tab B too (it switches when you return to it). Use a second browser profile, a private window or another browser for user B.

## Verify a change

| Area | Command | What it checks |
|---|---|---|
| Backend | `cd GG/Backend && npm run verify` | `check:syntax` (parses every source file) + `npm test` (Node's built-in test runner, `test/**/*.test.js`) |
| Backend + DB | `npm run migrate:status` / `npm run migrate` on a bootstrapped DB | New migrations apply (and `npx sequelize-cli db:migrate:undo --config src/config/sequelize.config.cjs` reverts them) |
| Backend lint | `cd GG/Backend && npm run lint` | ESLint (`eslint.config.js`). Currently 7 inherited errors, see Known issues. New code must not add errors or warnings |
| Backend smoke | `npm run diagnose` | Node version + Sequelize can connect |
| Frontend | `cd GG/Frontend && npm run verify` | production `vite build`, then `tsc --noEmit` (currently fails on the v5 baseline; see Known issues. New code must not add errors) |
| Frontend lint | `cd GG/Frontend && npm run lint` | ESLint with TypeScript + React Hooks rules. 0 errors (7 warnings) on the v5 baseline, so it's **blocking** in CI |
| CI | `.github/workflows/ci.yml` | Runs all of the above (with a MySQL service) on every push to `main` and every PR |
| Manual | Run both servers, exercise the feature in the browser (both UI languages, 360 px width) | Behavior / UI |

### Writing tests

- Backend tests live in `GG/Backend/test/`, named `*.test.js`, and use `node:test` + `node:assert/strict`. **No extra test framework.**
- Prefer testing services and middleware as plain functions. For HTTP-level tests, create the Express app without `listen` (see tasks/001 plan, which introduces `src/app.js`).
- Tests that need MySQL use the `DB_*` env vars (CI provides a bootstrapped, migrated DB). They must create and clean up their own rows.
- Tests must never call Gemini or Agora. Stub the LLM Gateway.

## Known issues (verified 2026-10-08 in Node 22 + MySQL 8 containers)

| Issue | Impact | Workaround / follow-up |
|---|---|---|
| `npm run migrate` **fails on an empty database**: `10add-game-session-challenge-badge-indexes` runs before `14create-GameSession` creates its table. There are also unnumbered duplicate migrations (`add-*.cjs`, `*.mjs`). | `Install_Guide.md` step 4 doesn't work as written | Import `database-import-all-in-one.sql` first, then `npm run migrate` (verified: server starts, health checks pass, register + login work). Follow-up task: make migrations build a DB from zero without renaming already-applied migrations. |
| `database-import-all-in-one.sql` contains sample rows copied from the previous team's DB (names/emails) | Personal data in the repo | Deferred (team decision 2026-10-11). Replace it with synthetic seed data in a later task |
| `tsc --noEmit` reports **66 errors** in v5 frontend code (mostly `src/api/*`, because `http.ts`'s interceptor returns `response.data` while types still say `AxiosResponse`) | Typecheck can't be a blocking gate yet | CI runs it non-blocking. Follow-up task: fix the `http` typing, then make it blocking |
| Backend ESLint finds **6 errors** in v5 code: `matchingController.js` (unreachable code; `id`, `userNative`, `userTarget` undefined → the legacy `/api/findMatch` route throws), `aiAssistantController.js:597` (unreachable code using undefined `result`). (The 7th, `return` inside `finally` in the logout handler, was removed by task 001a) | Real bugs in rarely used paths | Backend lint is non-blocking in CI. Follow-up task: fix these, then make it blocking |
| `vite build` warns that the main chunk is > 500 kB | Slower first load on mobile | Later: route-level code splitting |
| Server startup still runs `sequelize.sync()` (`DB_SYNC_MODE`) | Tables not in migrations (PostcardModel, VideoCallInvite, TeamMatch) only exist through sync | Covered by DDD Table 6 clean-up |

## Build and deploy (Plesk)

1. `cd GG/Frontend && npm run build`. Copy `build/*` into `GG/Backend/src/public/`.
2. Upload/pull to Plesk. Run `npm install` and `npm run migrate` from the Plesk Node.js panel (`npm run migrate:check` diagnoses env problems).
3. Set env vars in the Plesk Node.js panel (never upload `.env` with real secrets to git). `SESSION_SECRET` is required in production: the server refuses to start without it, with the `.env.example` placeholder, or with fewer than 32 characters. The first deploy with sessions (task 001a) logs everyone out once.
4. Restart the app. Check `/api/health` and `/api/db-health`.

## Repository hygiene

- Branch per task: `task/<NNN>-<slug>`. PR into `main` with at least one teammate review. CI must pass.
- Don't commit `.env`, `node_modules`, `GG/Frontend/build`, `GG/Backend/src/uploads`, or DB dumps containing real users.
- AI-assisted commits include a `Co-Authored-By:` trailer (team decision 2026-10-11). The inherited `.githooks/commit-msg`, which blocked these trailers, was removed.
