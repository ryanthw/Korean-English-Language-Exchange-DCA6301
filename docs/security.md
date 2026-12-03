# Security and Privacy

Source: DDD "Security and Privacy Considerations" (System Architecture) and "Security Considerations" questions 1–7 (Data Design). The DDD wins on any conflict.

## Authentication

**Current (v5) — known vulnerability.** Login (`POST /api/login`, `userController.handleLogin`) checks the bcrypt hash and returns the user's `id`. The browser stores it in `sessionStorage["lm_userId"]` (`AuthContext.tsx`) and sends it as a path/query/body parameter. **The server trusts that ID on every request.** A modified client can read or change any user's data, including `DELETE /api/v1/delete-user/:id`. In addition:
- `userController.js` keeps a module-level `currUser`, so `POST /api/logout` logs out whoever logged in **last on that server process**, not the caller.
- `RequireAuthLayout.tsx` only checks that sessionStorage has an ID. That is a UI convenience, not security.
- `GET /api/v1/users` returns every `useraccount` row (emails + password hashes) without login, and `GET /api/getUser/:userId` returns any user's row including `password`. `POST /api/games/award-xp` lets any caller grant XP to anyone.
- The frontend never calls `POST /api/logout`.

**Status (task 001a, branch `task/001a-sessions`):** sessions are server-side (MySQL `Session` table, `lm.sid` cookie) and every `/api` route except the allow-list returns 401 without one. Fixed: the `currUser` logout bug, the frontend logout and `/api/auth/me` bootstrap, `GET /api/v1/users` / `create-user` / `update-user` (removed), the `password` field in `GET /api/getUser/:userId`, and identity checks (403) on `delete-user`, `create-profile`, `update-profile`, `award-xp` and the chat/message endpoints. Writes (POST/PUT/PATCH/DELETE) from a page on another origin get 403 (`middleware/origin.js`): `SameSite=Lax` alone doesn't block other `*.gatech.edu` sites, which browsers treat as the same site. **Task 001b (branch `task/001b-identity-guards`):** every v5 route that takes the acting user's id (`userId`, `senderId`, `challengerId`, `ownerId`, `inviterId`, `callerId`, …) now returns 403 `{ code: "FORBIDDEN" }` when it differs from the session user (`self()` / `selfAny()` in `middleware/auth.js`, per route as in the [task 001 plan, Appendix A](tasks/001-session-auth-plan.md#appendix-a--route-classification)). Routes that read another user's public data (game profile, badges, profile view, a partner's availability/interests) stay open to any logged-in user. The unused legacy routes `/Dashboard`, `/findFriends`, `/createFriends`, `/api/addFriend` and `GET /api/v1/user-names` (which returned password hashes) were removed. On the multipart upload routes, a file stored before the guard rejects the request is deleted. **Still open (task 002):** resource ownership beyond the caller's id (e.g. whether a postcard, challenge, meeting or team belongs to the caller), the participants named in `upload-recording` and `generateTranscript`, and removing `userId` from request bodies.

**Target (this semester, DDD Q4):**
- On successful login the server issues a **signed session cookie**: `HttpOnly`, `Secure` in production, `SameSite=Lax`, signed with `SESSION_SECRET` from the environment.
- Sessions must survive Passenger restarts and work across processes. **Store them in MySQL, not memory.**
- Middleware on the Express API Server rejects any `/api` request without a valid session with **401** `{ code: "UNAUTHENTICATED" }`. Public allow-list: login, register, logout, `GET /api/auth/me`, `/api/health`, `/api/db-health`.
- Handlers take the caller's identity from the session (`req.user.id`), never from the request.
- Logout destroys the server session and clears the cookie.
- Idle session lifetime: 7 days, rolling (team decision 2026-10-11).
- Implemented by **[tasks/001-session-auth.md](tasks/001-session-auth.md)**.

**Passwords:** bcrypt, cost 10 (`userService.js`). Never log, return, or compare plain-text passwords. Never include `password` in any response. Use `attributes: { exclude: ['password'] }`.

## Authorization rules

| Resource | Rule |
|---|---|
| Own account/profile, interests, availability | Write: owner only. Read: owner, or anyone if `visibility = Show` (public fields only) |
| Chat + messages | Participants only (`privacyService.assertParticipant`) |
| Tutor sessions, messages, vocabulary | Owner only (`TutorSession.userId`) → otherwise **403** |
| Journal entries (planned, task 062) | Owner only (`JournalEntry.userId`) → otherwise **403** |
| Transcripts | Users linked in `TranscriptUsers` |
| Postcards | Sender or recipient |
| Activity feed | `recipientId` only. Never reveals activity between two other users |
| Meetings, call invites, challenges, friend requests | The two participants |
| Teams | Members read; owner edits/kicks/disbands |
| Catalog admin (`POST/PUT/DELETE /api/quests`, `POST /api/badges/sync`, `POST /api/v1/interests`) | No admin role exists yet. Require login, and return **403 in production** until an admin role is designed (team decision 2026-10-11). |

**Public profile fields** (what other users may see): `id, firstName, lastName, profileImage, native_language, target_language, target_language_proficiency, bio, interests, matchScore`. Showing `age, gender, profession, mbti, zodiac` on Discover cards is a v5 product decision; keep it. **Email is never public.** Discover no longer returns `ua.email` or matches `search` against it (task 042).

**Private profile fields** (owner only, never in another user's response): `preferred_partner_gender` (task 027). **Task 002 status, D6KELE-73 (task 044):** `GET /api/v1/getUserProfile/:userId` returns the whole row to its owner and, to anyone else, only the public fields above through the allow-list `PUBLIC_PROFILE_FIELDS` in `src/Service/profilePrivacy.js` (a new column is private by default). A `Hide` profile (`visibility` other than `Show`; NULL or blank counts as `Show`) is 404 for everyone but its owner. The routes `GET /api/v1/user-preferences`, `GET /api/getProfile/:userId` and `GET /api/findMatch/...` were removed: no callers, and each returned other users' whole profile rows, `Hide` ignored. **D6KELE-77 (task 077):** `GET /api/getUser/:userId` returns the account row (without `password`) to its owner and, to anyone else, only `PUBLIC_ACCOUNT_FIELDS` (`id, firstName, lastName, profileImage`; never `email`), with the same `Hide` → 404 rule. `lastName` is public because teams, challenges and call invites already show it (ticket-owner decision, 2026-11-28). **D6KELE-123 (task 079):** friend requests (`GET /api/v1/friendRequests/:userId`), the friends list (`GET /api/v1/friends/:userId`) and the challenge opponent list (`GET /api/challenges/friends/:userId`) no longer return the other user's email; before, each sent it to the other side of a request or friendship.

**Partner suggestions** (Discover, the AI Assistant's `partnerMatching` tool, the dashboard): all come from the Matchmaking Service (task 028), which only suggests `visibility = Show` profiles and never returns private fields. Before task 028 the assistant tool also suggested hidden profiles.

**User-facing privacy page:** `/privacy` (`GG/Frontend/src/app/components/legal/Privacy.tsx`, task 074) summarizes this file for users. When data handling changes (a new stored field, a new third-party service, new retention or deletion rules), update that page in the same PR and bump `LEGAL_LAST_UPDATED` in `legal/LegalPage.tsx`.

## AI and voice privacy

- **Only the LLM Gateway** (`src/Service/llmGateway.js`) holds the Gemini key and calls Gemini.
- **Data minimization (tutor):** send only conversation text, scenario prompt, target language and proficiency. **Never names, emails, or other profile fields.**
- **Data minimization (Writing Journal):** send only the entry text, the target and native languages and the proficiency level. The entry text goes in the user turn, never in the system instruction ([features/writing-journal.md](features/writing-journal.md)).
- **Prompts are assembled server-side.** The client sends only `content`. `systemPrompt` never leaves the server. User text is placed in the user turn, never concatenated into system instructions (prompt-injection mitigation).
- **Consent flags:** `ChatModel.aiAccessAllowed` and `Transcripts.aiAccess` must be true before chat/transcript content is sent to Gemini (`privacyService.assertAIAllowed`). Target: `aiAccessAllowed` becomes true only after **both** participants opt in. **D6KELE-75 (task 083):** `PUT /api/v1/chats/:chatId/privacy` works again (it used the model's factory and always returned 500). A participant of the chat, taken from the session, sets the flag for the chat; `aiAccessAllowed` must be a JSON boolean (otherwise 400). The both-participants rule is still open.
- **Notices (UI)** (English wording approved by the team 2026-10-11; Korean approved by Dr. Kim 2026-11-13, D6KELE-64. He also decided not to add a "may be reviewed by people at Google" sentence: llm-options.md D3):

  | Where | English | Korean |
  |---|---|---|
  | AI Tutor screen (first visit) and AI Assistant voice recorder | Your conversations with the AI Tutor are processed by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address. | AI 튜터와의 대화는 Google의 Gemini AI가 처리합니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요. |
  | Writing Journal (first visit, and before the first check until accepted) | Your journal entries are checked by Google's Gemini AI. Please don't share personal information such as your full name, phone number, or address. | 일기는 Google의 Gemini AI가 검사합니다. 실명, 전화번호, 주소 등 개인정보는 공유하지 마세요. **(Korean pending Dr. Kim's review)** |
  | Before first microphone use | Your browser converts your speech to text. In some browsers (such as Chrome), this happens on the browser company's servers. LangMatch never receives or stores your audio. | 음성은 브라우저가 텍스트로 변환합니다. 일부 브라우저(예: Chrome)에서는 이 변환이 브라우저 회사의 서버에서 이루어집니다. LangMatch는 사용자의 음성을 받거나 저장하지 않습니다. |

  The AI Assistant recorder sends audio to Gemini (unlike the tutor), so its notice says "AI Assistant" instead of "AI Tutor", and it does **not** use the "never receives your audio" sentence.
- **No tutor audio** reaches or is stored by LangMatch. The microphone listens only after the learner taps the mic, until they tap again or stop speaking, with a visible indicator.
- **Retention:** `TutorSession.saveHistory = false` → delete that session's messages when it ends. Users can delete tutor and assistant history.

## Abuse and cost control

- Per-user daily AI limits → 429 (see api.md). Limits must not be in-memory only.
- Validate all request bodies (zod). Cap tutor message length at 1000 characters.
- Rate-limit `POST /api/login` per IP+email: **5 failed attempts per 15 minutes**, then 429 until the window passes (team decision 2026-10-11). Store counters in MySQL. This is a separate task after 001 (it's out of scope for 001).

## Uploads

- Images: JPEG/PNG/GIF/WebP, ≤ 5 MB, renamed `<epoch-ms>-<random>.<ext>`. **Planned:** check content type, not just extension.
- Recordings: `.webm` ≤ 100 MB, currently saved in `uploads/recordings/` **inside the public `/uploads` path with predictable names** (`recording-<userId>-<ts>.webm`). **Planned:** move them outside the web root and delete each one after transcription.

## Secrets and configuration

- Secrets live only in server environment variables (Plesk) or a local, **untracked** `GG/Backend/.env`. Template: `GG/Backend/.env.example`.
- ⚠️ **v5 committed `GG/Backend/.env` to git**, including live Gemini/Agora keys and DB credentials (the file also contains merge-conflict markers). This branch removes it from tracking. Those keys remain in git history, so **they were rotated** (D6KELE-72): production has run on team-owned secrets since 2026-11-15 (a Google AI Studio project under `langmatch.dca6301@gmail.com`, a team Agora project, a new Plesk DB password). Where each secret lives on the server: development.md → "Build and deploy (Plesk)". **Still to do:** revoke the old v5 Gemini key, Agora project and DB credentials (D6KELE-72).
- Never commit `.env`, keys, tokens, DB dumps with real user data, or `uploads/`.

## Transport

HTTPS only in production (Plesk-managed TLS). It's also required for microphone access. CORS allow-list is in `server.js` (production domain + localhost in dev; extend with `CORS_ORIGINS`). DB is reachable only via localhost/socket. Agora tokens expire after 1 h. **Planned:** enable Agora AES-GCM channel encryption.
