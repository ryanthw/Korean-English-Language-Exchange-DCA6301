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
cp .env.example .env                          # fill in DB_*, SESSION_SECRET, optional GEMINI/AGORA keys (see "Getting a Gemini key")
npm install
# Bootstrap the schema + sample data, THEN apply newer migrations (see "Known issues"):
mysql -u root languageexchangematchmaker < ../../database-import-all-in-one.sql
#   (Docker: docker exec -i korean-english-language-exchange-dca6301-db-1 mysql -uroot languageexchangematchmaker < ../../database-import-all-in-one.sql)
npm run migrate

# 3. Frontend
cd ../Frontend
npm install --legacy-peer-deps
```

## Getting a Gemini key

Only needed to try the AI Tutor, AI Assistant or translator locally. **Tests never call Gemini**, so `npm test` works without a key. Without one, those features return 503.

**Development: use your own key.** Gemini's free quota (about 15 requests a minute and 500 a day per model) belongs to the Google project the key comes from, and every key in a project shares it. If developers use the production key, local testing uses up production's quota.

1. Go to https://aistudio.google.com/apikey with your own Google account. Choose **Create API key** in a **new** project (for example `langmatch-dev-<yourname>`).
2. Put it in your untracked `GG/Backend/.env` as `GEMINI_API_KEY=…`. Leave `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` as in `.env.example`. New projects can't use `gemini-2.5-flash-lite`.
3. Never commit the key or paste it into code, tickets or chat. If it leaks, delete it in AI Studio and create a new one.

**Production:** the Google AI Studio project is owned by the team account `langmatch.dca6301@gmail.com` (D6KELE-72, decided 2026-11-07: the team takes ownership of all production keys; this replaces task 025 D8's "owned by Dr. Kim"). Its key replaced the v5 keys that leaked in git history (security.md) and has been in production since 2026-11-15. The key values live in the team vault, never in the repo, tickets or chat.

1. To change the key: create it in that project, then set `GEMINI_API_KEY` (plus `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite`) in the Plesk Node.js panel and restart the app. Update the vault.
2. Open https://aistudio.google.com/rate-limit for that project. Record the free-tier numbers for both models, with the date, in [research/llm-options.md](research/llm-options.md) section 9.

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
| Backend + DB | `npm run migrate:status` / `npm run migrate` on a bootstrapped DB | New migrations apply, and `down` reverts them. **Always undo by name** (see "Rolling back a migration" below) |
| Backend lint | `cd GG/Backend && npm run lint` | ESLint (`eslint.config.js`). 0 errors, 0 warnings since the D6KELE-53 cleanup (2026-11-02), and **blocking** in CI. Keep it at zero |
| Backend smoke | `npm run diagnose` | Node version + Sequelize can connect |
| Frontend | `cd GG/Frontend && npm run verify` | production `vite build`, then `npm test` (Vitest unit tests, `src/**/*.test.ts`), then `tsc --noEmit` (currently fails on the v5 baseline; see Known issues. New code must not add errors). Tests run before `tsc` so the baseline doesn't stop them |
| Frontend tests | `cd GG/Frontend && npm test` | Vitest, `node` environment. **Blocking** in CI |
| Frontend lint | `cd GG/Frontend && npm run lint` | ESLint with TypeScript + React Hooks rules. 0 errors, 0 warnings, **blocking** in CI. Keep it at zero |
| CI | `.github/workflows/ci.yml` | Runs all of the above (with a MySQL service) on every push to `main` and every PR |
| Manual | Run both servers, exercise the feature in the browser (both UI languages, 360 px width) | Behavior / UI |

### Testing in both UI languages

The UI language comes from the signed-in user's native language, and there is no toggle in the app (task 073). To check both languages:

- **Use two local test accounts:** one with native language **English** (English UI) and one with native language **Korean** (Korean UI). This is the real path users take, so use it for acceptance checks.
- **Dev-only shortcut:** in `npm run dev`, open `/dev/colors` and use the language button to set an override that beats the profile on every page. "Use profile language" clears it. From the console: `localStorage.setItem('lm_lang_dev', 'ko')` then reload (`removeItem('lm_lang_dev')` to clear). Production builds ignore this key.

### Rolling back a migration: always name it

**Never run a bare `db:migrate:undo`.** sequelize-cli undoes the migration whose file name sorts **last alphabetically**, not the one you just applied. The unnumbered legacy files (`add-xp-level-to-users.cjs`, `add-friend-request-status.cjs`, …) sort after every `NN…` file, so a bare undo reverts one of them instead. `add-xp-level-to-users.cjs` drops `useraccount.xp` and `level`, which wipes every user's XP and level. This has hit the local dev DB several times (last on 2026-11-02 while testing migration 28).

```bash
cd GG/Backend
npx sequelize-cli db:migrate:undo --name 28seed-ProfileInterests.cjs --config src/config/sequelize.config.cjs
npm run migrate        # re-apply it
```

- Check the exact file name with `npm run migrate:status` first.
- Never use `db:migrate:undo:all`. It runs every legacy `down`, including the destructive ones.
- Your local dev DB is also the test DB, so a wrong undo destroys real local data. If it happens, re-import `database-import-all-in-one.sql` and run `npm run migrate`.
- **Never undo `28seed-ProfileInterests.cjs` in production.** Production already had all ten labels before 28 ran (it inserted nothing), but its `down` deletes any of them that no user has picked, including rows that existed before the migration.

### Writing tests

Convention set 2026-10-22 (Ryan Walker, with task 003).

**Tests ship with the code.** Every implementation step that adds or changes logic adds or updates its tests in the **same commit**. A PR that adds logic without tests must say why in its description. Each task plan lists the tests for each step.

**Tools.** Backend tests live in `GG/Backend/test/` and use `node:test` + `node:assert/strict`. **No extra test framework.** For stubs, use `node:test`'s built-in `mock` (`t.mock.method(obj, 'name', fn)`); don't add mocking libraries.

**Kinds of tests and file names**

| Kind | File name | Needs | Runs |
|---|---|---|---|
| Unit: pure functions, middleware with fake `req`/`res` | `<module>.test.js` | Nothing | Always |
| DB: services that read/write MySQL, migrations | `<module>.db.test.js` | `DB_*` env vars, a bootstrapped + migrated DB | Only when `DB_HOST` is set (CI always sets it): `describe('…', { skip: !process.env.DB_HOST }, …)` |
| HTTP: routes end to end | `<area>.http.test.js` | `createApp()` from `src/app.js` (no `listen` on a fixed port; use `listen(0)`) | Always. Cases that need MySQL skip as above |

**Write code so it can be tested**

- **Put the logic in pure functions.** A service that reads the DB and then computes something should be split: a small DB layer that fetches rows, and exported pure helpers that turn rows into the result. Most tests then need no database. (Example: task 003's `localDate.js` and `progressService` shaping helpers.)
- **Pass time in.** Functions that depend on "now" take it as an argument with a default (`at = new Date()`), so tests can fix the date. Don't read `Date.now()` deep inside logic.
- **Raw queries that write or compare a `Date` use `bind`, not `replacements`.** Sequelize formats `Date` replacements in the Node process's local zone (EST on the Plesk host) but bind values and model writes in UTC, so a replacement stores a different instant (D6KELE-78). `test/rawDateWrites.db.test.js` runs under `America/New_York` to catch this.
- **Keep routes and controllers thin.** Validation and rules live in services (routes → controllers → services → models), where they can be called directly.
- **Read config through one helper** (e.g. `gameConfig.js`) so tests and code agree on the values.
- **Return values, don't just log.** A function whose only effect is a `console.log` can't be checked.

**DB and HTTP test rules**

- Create your own rows (unique emails/markers, e.g. `test+<random>@example.com`), never rely on the sample data's ids, and delete what you created in `after`. Your local dev DB is the test DB, so leftovers pollute it.
- Test files run in parallel against one database, so never touch another file's rows (D6KELE-56). Don't pick existing rows with a query (e.g. "any two profiles without a friendship"): you may get another file's temporary users while it deletes them. Don't create rows that a route matches for everyone either, e.g. an active quest with `gameType` NULL ("any game"), which every `POST /api/quests/user/increment` writes progress for. Give such rows a random marker of your own, for example a `gameType` of test- plus a random suffix, and apply it after any per-call overrides so a fixture can't set it back to NULL.
- Close DB pools in `after` (`db.sequelize.close()`, `pool.end()`), or the test process hangs.
- Tests must never call Gemini or Agora. Stub the LLM Gateway.

**What to cover** for new logic: the normal case, each validation/error branch (400/401/403/404/409), that another user's data is never returned, and edge cases the spec names (e.g. time zones around midnight).

**Run:** `npm test` (all), `node --test test/<file>.test.js` (one file). With `DB_*` set to your Docker DB, the DB tests run locally too.

**Frontend** (Vitest, added in task 075 / D6KELE-81):

- Put frontend logic (data mapping, formatting, date math, state rules) in plain TypeScript functions outside components, and test those. Component, DOM and end-to-end tests are out of scope for now: there's no jsdom and no browser runner.
- Tests sit next to the module as `<module>.test.ts` (for example `src/lib/voice/voiceUtils.test.ts`). Import `describe` / `it` / `expect` from `vitest` explicitly (no globals). The `@` alias works, because `vitest.config.ts` reuses `vite.config.ts`.
- Same rules as the backend: pass time in, never call the network, Gemini or Agora, and ship the tests in the same commit as the logic.
- **Run:** `npm test` (all), `npx vitest run src/lib/voice` (one folder or file), `npx vitest` (watch mode).

## Known issues (verified 2026-10-08 in Node 22 + MySQL 8 containers)

| Issue | Impact | Workaround / follow-up |
|---|---|---|
| `npm run migrate` **fails on an empty database**: `10add-game-session-challenge-badge-indexes` runs before `14create-GameSession` creates its table. There are also unnumbered duplicate migrations (`add-*.cjs`, `*.mjs`). | `Install_Guide.md` step 4 doesn't work as written | Import `database-import-all-in-one.sql` first, then `npm run migrate` (verified: server starts, health checks pass, register + login work). Follow-up task: make migrations build a DB from zero without renaming already-applied migrations. |
| `database-import-all-in-one.sql` contains sample rows copied from the previous team's DB (names/emails) | Personal data in the repo | Deferred (team decision 2026-10-11). Replace it with synthetic seed data in a later task |
| `tsc --noEmit` reports **66 errors** in v5 frontend code (mostly `src/api/*`, because `http.ts`'s interceptor returns `response.data` while types still say `AxiosResponse`) | Typecheck can't be a blocking gate yet | CI runs it non-blocking. Follow-up task: fix the `http` typing, then make it blocking |
| `vite build` warns that the main chunk is > 500 kB | Slower first load on mobile | Later: route-level code splitting |
| Server startup still runs `sequelize.sync()` (`DB_SYNC_MODE`) | Tables not in migrations (PostcardModel, VideoCallInvite, TeamMatch) only exist through sync | Covered by DDD Table 6 clean-up |

## Build and deploy (Plesk)

Production is a Node app on Georgia Tech Plesk (`web-plesk62.oit.gatech.edu:8443`, Georgia Tech VPN required), serving `https://languagematchmaker.modlangs.gatech.edu`. The full checklist, with backups, pre-checks, the smoke test and rollback, is the deploy ticket in Jira (Sprint 2: D6KELE-68; the Sprint 1 record is the 2026-11-04 comment on D6KELE-54). This section is the short version and the facts the checklist depends on.

**How production is set up** (verified 2026-11-15, Sprint 2 deploy, tag `sprint-2-release`):

| Item | Value |
|---|---|
| Plesk Git | This repo (`git@github.com:ryanthw/Korean-English-Language-Exchange-DCA6301.git`), branch `main`, **manual** deploy to `/httpdocs` (the repo root maps to `/httpdocs`), read-only GitHub deploy key, no post-deploy actions |
| App | Node.js panel: app root `/httpdocs/GG/Backend`, startup file `app.cjs`, Node 22, Passenger |
| Document root | `/httpdocs/GG/Backend/src/public`. The built frontend goes here, and git doesn't track it. The `index.html`/`assets` in the `/httpdocs` root are stale leftovers from v5 |
| Env vars in the Node.js panel | **All app secrets:** `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `NODE_ENV`, `SESSION_SECRET`, `DB_SYNC_MODE=off`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` |
| `GG/Backend/.env` on the server | **Only** a copy of the real `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, for the migration CLI (see "Migrations" below). Not reachable over the web. Agora and Gemini moved to the panel on 2026-11-15 |
| Secret owners | Team-owned since D6KELE-72 (rotated 2026-11-14, live 2026-11-15): Google AI Studio project under `langmatch.dca6301@gmail.com`, a team Agora project, and a new DB password. Values live in the team vault. When the DB password changes, update it in Plesk Databases, the Node.js panel **and** the server `.env` |
| Running npm scripts | Node.js panel → **Run Node.js commands**. The box already starts with `npm`, so type `run migrate:status`. The Plesk **SSH Terminal** is a chroot with no `node`, `npm` or `git`, so don't use it for this |

**Steps**

1. **Build locally:** `cd GG/Backend && npm ci && npm run verify && npm run lint`; `cd GG/Frontend && npm ci && npm run lint && npm run build`. Zip the **contents** of `GG/Frontend/build/` (`index.html`, `config.js`, `assets/`). `config.js` keeps `API_BASE_URL: ''` (same origin).
2. **Back up:** a DB dump (Databases → Export Dump) and an archive of `GG/Backend/src/uploads`, `GG/Backend/src/public` and `GG/Backend/.env`. Keep both private, outside the repo.
3. **Pre-check pending migrations** in phpMyAdmin (`SELECT name FROM SequelizeMeta ORDER BY name;`), and check whatever each pending migration assumes (table names are case-sensitive: `lower_case_table_names = 0`).
4. **Disable the app** in the Node.js panel. The Node.js tile disappears while it's disabled; find it again through the Plesk search bar ("Node.js").
5. **Deploy:** Git → **Pull now** → **Deploy now**. Then upload the frontend zip to `GG/Backend/src/public/` and **Extract** it, overwriting.
6. **Env vars:** add any new ones in the Node.js panel (never commit real values). `SESSION_SECRET` is required in production: the server refuses to start without it, with the `.env.example` placeholder, or with fewer than 32 characters. Changing it logs everyone out.
7. **NPM install** (Node.js panel button). Don't run `npm audit fix` on the server.
8. **Migrate** (Run Node.js commands): `run migrate:check` → `run migrate:status` → `run migrate` → `run migrate:status`. If a migration fails, stop with the app still disabled.
9. **Enable** and **Restart App**. Check `/api/health`, `/api/db-health`, and that a logged-out `/api/auth/me` returns 401. Then run the smoke test from the deploy ticket. When checking page routes with `curl`, send `-H "Accept: text/html"`: the SPA fallback only serves `index.html` to requests that accept HTML, so a bare `curl /home` gets Express's "Cannot GET" 404 even when the site is fine.

**Migrations: credentials.** "Run Node.js commands" does **not** receive the panel's custom env vars, and `src/config/sequelize.config.cjs` loads `GG/Backend/.env` with `override: true`. So the migration CLI only sees the `.env`. If its `DB_*` lines are wrong (v5 left `root` and an empty password), migrations fail with `Access denied for user 'root'@'localhost'`. Keep the real `DB_*` in the server's `.env`. The running app loads `.env` without override, so the panel values still win there. `npm run migrate:check` shows which values the CLI sees (lengths only, never secrets).

**Migrations: order.** Run them while the app is **disabled**. If new code boots first and `DB_SYNC_MODE` isn't `off`, `sequelize.sync()` creates the new tables without their migration, so the seed or backfill never runs, and `npm run migrate` then fails with "table already exists".

## Repository hygiene

- Branch per task: `task/<NNN>-<slug>`. PR into `main` with at least one teammate review. CI must pass.
- Don't commit `.env`, `node_modules`, `GG/Frontend/build`, `GG/Backend/src/uploads`, or DB dumps containing real users.
- AI-assisted commits include a `Co-Authored-By:` trailer (team decision 2026-10-11). The inherited `.githooks/commit-msg`, which blocked these trailers, was removed.
