# AGENTS.md — LangMatch (Team DCA-6301)

Persistent instructions for AI coding agents (Claude Code, Cursor, Copilot, Codex, …) working in this repo. Project facts live in `docs/`. This file says **how to work**. Don't copy specs into it; link to them.

## What this repo is

LangMatch: a Korean/English language-exchange web app for Dr. Yongtaek Kim (Georgia Tech). We inherited v5.0.0 from a previous team and are extending it this semester with an **AI Tutor** (capstone), **voice conversation** with the tutor, a **Home Dashboard**, and **better matching**. The app lives in `GG/`: `GG/Backend` (Express + Sequelize/MySQL), `GG/Frontend` (React 18 + TS + Vite + Tailwind/Radix). Everything else at the repo root is docs, SQL dumps, or legacy.

## Authoritative sources (read before planning)

1. `docs/LangMatch_Detailed_Design_Document_v2.pdf`: the team's approved design. It wins every conflict.
2. `docs/README.md`: index of the Markdown specs (architecture, data model, API, security, features, UI, development).
3. `docs/tasks/<NNN>-*.md`: the task you were given, with scope and acceptance criteria.
4. The code shows the current state, not the intended design. When the code disagrees with the specs, implement the spec **only if your task covers it**. Otherwise report the gap.

## Hard constraints

- **Free to operate.** No paid APIs or services. No new always-on processes. Production is a single Node app on Georgia Tech Plesk shared hosting (Passenger, possibly multiple processes). So **no correctness-critical in-memory state**: sessions, rate limits and counters go in MySQL.
- **Identity comes from the server session**, never from a `userId` in the request (once task 001 lands). Every endpoint that touches user data checks ownership (401/403). See `docs/security.md`.
- **Only `GG/Backend/src/Service/llmGateway.js` calls Gemini.** Never send names, emails or profile fields to the AI. Build prompts server-side. Never return `systemPrompt` to the browser.
- **No audio for the tutor reaches the server.** STT/TTS are browser Web Speech API only.
- **Schema changes = new migration** (`src/migrations/NN<verb>-<Thing>.cjs`, next number in sequence, with `down`) + model + `database/schema.mysql.sql`. Never rely on `sequelize.sync()`. Never use `DB_SYNC_MODE=alter|force`.
- **Undo migrations by name only:** `npx sequelize-cli db:migrate:undo --name <file> --config src/config/sequelize.config.cjs`. A bare `db:migrate:undo` (or `:all`) reverts the unnumbered legacy migration that sorts last (e.g. `add-xp-level-to-users.cjs`, which drops every user's XP/level), not yours. See `docs/development.md` → "Rolling back a migration".
- **Layering:** routes → controllers → services → models. Frontend talks to the backend only via `GG/Frontend/src/api/*` using the shared `http` client.
- **Bilingual UI:** every new user-visible string uses `t('English', '한국어')` from `useLanguage()`. Reuse `components/ui/*` and theme tokens. Don't add UI libraries.
- **Secrets:** never read, print, or commit `.env` values or keys. Use `GG/Backend/.env.example` for new variables.
- **Don't touch legacy/out-of-scope areas** unless the task says so: `GG/socket/`, `Language Exchange Matchmaker App*/` folders, `src/configs/`, `*.mjs` migrations, root `database-*.sql` dumps, `GG/Backend/src/public/` build output.

## How to approach a nontrivial task

1. **Read** the task file and every spec it references, then the relevant code. Search the codebase for every caller before changing a shared function or endpoint.
2. **Plan first, then stop.** Write a plan before editing code: files to change, new files, migrations, endpoint contracts, test plan, risks, and anything the specs leave open. Save it as `docs/tasks/<NNN>-*-plan.md` and **stop for team review**. Implement only after a human approves the plan.
3. **Implement in small steps** that each keep the app runnable. Match the surrounding code style (ESM in `src/`, CommonJS `.cjs` for migrations/seeders, 2- or 4-space as the file already uses).
4. **Keep the diff focused.** No drive-by refactors, renames or formatting of untouched code. Note unrelated problems in your final report instead of fixing them.

## Verification (required before you say "done")

- Backend: `cd GG/Backend && npm run verify` (syntax check + `node:test` tests) and `npm run lint` (don't add new ESLint errors/warnings). Add tests for new services, middleware and endpoints in `GG/Backend/test/`, **in the same commit as the code they test**, following `docs/development.md` → "Writing tests" (test kinds, file names, writing testable code). Plans list the tests for each step.
- Schema: run `npm run migrate` against a freshly bootstrapped database (`docker compose up -d db` + the import in `docs/development.md`), and confirm `down` works for new migrations.
- Frontend: `cd GG/Frontend && npm run lint` (must pass) and `npm run verify` (build + typecheck; don't add new type errors).
- For UI changes, run both servers (`docs/development.md`) and check the flow in English and Korean at 360 px width.
- Report exactly what you ran and the results. If something could not be run (no DB, no key), say so explicitly. Never claim untested behavior works.

## When requirements are unclear

- Look for the answer in the DDD and `docs/`. Items marked `TODO(team)` are **open team decisions**. Don't decide them in code.
- If a decision would change the data model, an API contract, security behavior, UX copy, or anything visible to the client, **stop and ask** with 2–3 concrete options and a recommendation.
- For small, reversible implementation details (private helper names, internal structure), choose the option most consistent with the existing code and list it in your report.
- Never invent requirements, endpoints or fields that aren't in the specs or the task.

## Git

- Work on a branch `task/<NNN>-<slug>`. Never push to `main`, force-push, or rewrite history.
- Commit messages: imperative summary + why. AI-assisted commits **should** include a `Co-Authored-By:` trailer naming the AI tool (team decision 2026-10-11).
- Never commit `.env`, keys, `node_modules`, build output, uploads or real user data.
