# Architecture

Source: DDD "System Architecture", Figure 1, Tables 2–3.

## Constraints that drive every decision

- **Free to operate.** Gemini free tier, the browser's Web Speech API, and Georgia Tech Plesk hosting. Do not add paid services, a second server process, or a hosted database.
- **Single Node.js app on Plesk shared hosting**, run by Phusion Passenger (`GG/Backend/app.cjs` → `src/server.js`). Express serves both the API and the built SPA. Passenger may run more than one process, so **no in-process state may be required for correctness** (sessions, rate limits, caches must survive a restart and work across processes).
- **One semester, four people.** Extend the existing code; don't rewrite it. Microservices and server-rendered MVC were considered and rejected (DDD Rationale).

## Layers and components

Three layers. Outside services are reached only through specific components.

| Layer | Component | Location | Status |
|---|---|---|---|
| Presentation (browser) | Existing Feature Pages (Discover, Partners, Chat, Schedule, Games, Postcards, Profile, Agora call) | `GG/Frontend/src/app/components/` | v5 |
| | **Home Dashboard** | `GG/Frontend/src/app/components/` (replaces `DashboardHome.tsx` content) | New |
| | **AI Tutor Interface** | `GG/Frontend/src/app/components/tutor/` | New |
| | **Voice I/O Module** (wraps Web Speech API) | `GG/Frontend/src/lib/voice/` | New |
| | API Client (Axios, one module per feature) | `GG/Frontend/src/api/` | v5, extend |
| Business (Node/Express) | Express API Server + middleware (session check, validation, rate limits) | `GG/Backend/src/server.js`, `src/route/`, `src/middleware/` (new) | v5, extend |
| | Core Services (profiles, friends, chat, scheduling, games, dashboard summary) | `GG/Backend/src/Service/`, `src/controller/` | v5, extend |
| | Matchmaking Service | `GG/Backend/src/Service/matchingService.js` | v5, consolidate (see features/matching.md) |
| | Transcription Service (FFmpeg + whisper.cpp, background) | `recordingController.js`, `transcriptService.js` | v5, unchanged |
| | **AI Tutor & Assistant Services** | `src/Service/tutorService.js` (new), `aiAssistantController.js` (v5) | New / v5 |
| | **LLM Gateway** — the *only* code that calls Gemini | `src/Service/llmGateway.js` (new) | New |
| Data | Sequelize ORM — the only component that talks to MySQL | `src/models/`, `src/migrations/`, `src/seeders/` | v5, extend |
| | MySQL (`languageexchangematchmaker`, InnoDB, utf8mb4) | Plesk | v5 |
| | Uploads File Store | `GG/Backend/src/uploads/` | v5 |
| External | Google Gemini (free tier), Agora RTC, browser Web Speech API | — | — |

Dependency rules (enforce in code review):

1. Frontend pages call the backend **only** through `src/api/*` modules using the shared `http` client (`src/api/http.ts`). No raw `fetch` to the backend in new components.
2. Routes → controllers → services → models. New routes must not query the DB directly. (v5 has inline route handlers in `gameRoutes.js`, `teamRoutes.js`, etc. Leave them alone unless a task covers them.)
3. **Only the LLM Gateway (`src/Service/llmGateway.js`) imports `@google/genai`**, the current Gemini SDK (a test enforces this). New code goes through the gateway. The v5 callers `aiAssistantController.js`, `translateController.js` and `mcp/tools/pronunciation.js` still create their own `@google/generative-ai` client (deprecated SDK). Migrating them is a separate task.
4. Secrets (`GEMINI_API_KEY`, `AGORA_APP_CERTIFICATE`, `SESSION_SECRET`, `DB_*`) are read only on the server, from environment variables.

## Key technology decisions (DDD Table 3)

| Decision | Choice | Rejected | Why |
|---|---|---|---|
| Tutor LLM | Gemini free tier behind the LLM Gateway: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), with `GEMINI_FALLBACK_MODEL` (default `gemini-3.1-flash-lite`) when it's out of quota ([research/llm-options.md](research/llm-options.md)) | Self-hosted model; paid APIs | Free, already proven in v5, good Korean; can't self-host on shared hosting |
| STT / TTS | Browser Web Speech API | Server Whisper; cloud speech APIs | No cost, no server load, no audio on our server; Whisper is too slow on Plesk for a ~5 s reply |
| Matching | Existing weighted score, made configurable and explainable | Embeddings; ML ranking | Explainable; small user base |
| Tutor data | New normalized `Tutor*` tables | Reusing `AIChats` JSON blob | Tutor history is separate; dashboard needs per-message counts |
| Auth | Server-issued signed session cookie checked by middleware | Trusting client-sent `userId` (v5) | Per-user limits and tutor history need a trusted identity |
| Chat transport | HTTPS polling every 3 s (`Chat.tsx`) | Socket.io | Plesk runs one Node app; `GG/socket/` is legacy and not used by the current frontend |

## Runtime topology

- **Production:** `https://languagematchmaker.modlangs.gatech.edu` (GT VPN recommended). Plesk runs `GG/Backend/app.cjs`. Built SPA files are copied into `GG/Backend/src/public/`. MySQL is on the same host and reached by localhost or socket only.
- **Development:** Vite dev server on `:5173` proxies `/api` and `/uploads` to Express on `:8080` (`GG/Frontend/vite.config.ts`). Because of the proxy, the browser sees one origin, so session cookies work in dev without cross-site settings.

## Known architectural debt (don't fix incidentally)

- Schema is created by **both** migrations and `sequelize.sync()` at startup (`server.js` `runAfterListen`, controlled by `DB_SYNC_MODE`). New tables **must** have a migration; don't rely on sync.
- Duplicate/legacy folders: `src/configs/` vs `src/config/`, `.mjs` duplicates in `src/migrations/`, `GG/socket/`, and the two `Language Exchange Matchmaker App*` folders at repo root (old Figma exports, not built). Treat them as read-only.
- The MCP server (`src/mcp/`) binds port 4000 and is disabled in production unless `ENABLE_MCP=1`.
