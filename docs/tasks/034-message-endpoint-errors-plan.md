# Task 034 plan — Message and chat endpoints must not crash the server

Status: **approved by the ticket owner (Davis Ryan), 2026-11-08: all recommendations (D1–D4) as written.** Implemented on `task/034-message-endpoint-errors`.

Task: [034-message-endpoint-errors.md](034-message-endpoint-errors.md) · Jira D6KELE-60

## What the code does today (findings)

Read from `origin/main` at `c2aa5d3`.

**The crash is real, and ordinary use can trigger it.** Each case below ran in its own Node 22 process against the real app and a throwaway MySQL 8 database (`database-import-all-in-one.sql`, then `npm run migrate`). "Mocked" means the database call was replaced with one that throws.

| Request (as a logged-in chat participant) | Result |
|---|---|
| Normal send; 255-character message | 200, process alive (controls) |
| **`POST /api/v1/messages`, 256 or 5,000 characters** | **Process exits** (`Data too long for column 'text'`) |
| `POST /Message` (legacy), 5,000 characters | Process exits (same error) |
| `POST /api/v1/messages`, `text` is an object | Process exits (Sequelize validation error) |
| `POST /api/v1/messages`, no `senderId` | Process exits (cause not captured) |
| `POST /Chat` (legacy) | Process exits (cause not captured) |
| Mocked failure: message insert, message read | Process exits |
| Mocked failure: `findChats`, `findChat`, `createChat` | Process exits |
| Mocked failure: participant check | Process survives, but the **raw error text is sent to the client** |

Further findings:

1. **Long messages reach this crash through the normal UI.** The bootstrapped column is `varchar(255)`, the model is `DataTypes.STRING`, and the chat input has no `maxLength`. `schema.mysql.sql` says `TEXT`, so the sources disagree. The production column hasn't been checked.
2. **The participant check breaks AC1.** `checkParticipant` returns `e.message` for any error, which is right for its 403 and 404 and wrong for a database failure.
3. **The ticket is slightly out of date.** The service no longer uses `new Promise(async …)` wrappers. It's plain `async` code, so the fix is still in the controllers. No service change is needed.
4. **A saved message can't be reported as failed by a later step.** `recordActivity` and `recordMessageEvent` both catch their own errors, so AC2's activity writer is unaffected.
5. **The response body should use `message`, as the ticket says.** `callInviteRoutes.js` uses `error`, but `message` matches these handlers' existing bodies.
6. **`console.error(err)` would log message text.** Sequelize errors carry the SQL in `err.sql`. Logging `err.message` only avoids that, and `recordMessageEvent` already does it.
7. **The UI needs no change for a 500.** `Chat.tsx` removes the optimistic message and puts the text back in the input. It shows no error, so the learner gets no explanation (D3).

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How much of `chatController.js` to fix | (a) Only the message handlers. (b) Also `createChat`, `findChats` and `findChat`, which crash the same way. (c) (b), plus `updatePrivacy` and `getChatById`, which don't crash but return `e.message` | **(c).** The ticket asks to check this file, `Chat.tsx` calls `findChats` and `createChat` when it opens a conversation, and the two extra changes are one line each |
| D2 | Process-level safety net | (a) Not here; open a follow-up ticket. (b) An async route wrapper in this PR. (c) An `unhandledRejection` logger in this PR | **(a).** A rough scan flagged 8 more handlers with `await` and no `try` (`APIController.getProfileByUserId`, `matchingController.handleGetUser`, `transcriptController.generateTranscript`/`getTranscripts`, `userController.handleDataPopulation`/`handleGetUser`/`handleGetProfile`/`handleTranslator`). They're unverified and outside this ticket. A wrapper touches every route and deserves its own review. **Try to schedule the follow-up before the Nov 15 demo.** (c) alone would leave requests hanging and the process in an unknown state |
| D3 | Messages over 255 characters | (a) Stop the crash only; they return 500 and the text goes back in the input with no explanation; open a follow-up. (b) Also return 400 and add `maxLength` plus bilingual copy in the UI. (c) Also widen the column to `TEXT` with a migration | **(a).** It meets AC1 and AC2 with the smallest diff, and the crash is the urgent part. (b) and (c) change the API, UI or schema, and the team should choose between them. The follow-up should check the production column first |
| D4 | `console.log(messageData)` in `findMessages` writes every message read to the server log | (a) Remove that one line. (b) Leave it and report it | **(a).** It's private content, in a handler this task rewrites. The other `console.log` calls in `chatController.js` and `chatService.js` stay and are reported |

## Implementation

**`src/controller/messageController.js`**

- Wrap `addMessage`, `findMessage` and `findMessages` in `try/catch`. On error, log `[chat] <handler> failed:` with `err?.message || err`, and return `500 { message: 'Internal server error' }`.
- `checkParticipant`: keep the status and message when `e.status` is set (403, 404). Otherwise, log and return the generic 500.
- Success responses don't change.

**`src/controller/chatController.js`**

- Per D1: the same `try/catch` for `createChat`, `findChats` and `findChat`, and the generic 500 in `updatePrivacy` and `getChatById`.

No migration, API contract change or frontend change. `api.md` doesn't list these routes' errors, so it needs no edit.

## Tests

New file `GG/Backend/test/chatErrors.http.test.js`, using `createApp()` with a `MemoryStore` session and `listen(0)`. Stubs use `t.mock.method`, so these run without a database. Each request has a timeout, so a handler that never answers fails the test instead of hanging.

1. Failing message insert and read (`POST /api/v1/messages`, `GET /api/v1/messages/:chatId`, legacy `/Message`): 500, the exact generic body, no error text in the response, and the next request is answered (AC1).
2. Failing participant check: generic 500, no error text. A missing chat is still 404 and a non-participant is still 403.
3. Failing `createChat`, `findChats`, `findChat`, `updatePrivacy`, `getChatById`: generic 500, and the next request is answered.
4. Logged-out requests are still 401, and another user's `senderId` is still 403.
5. DB cases (skipped without `DB_HOST`):
   - a normal send and read return the same status and response shape, and `chatMessages` and the `message` activity event are still written (AC2);
   - a 256-character message returns 500 and the next normal send works.

**Checks**

- `npm run verify` with and without MySQL 8, and `npm run lint`, in throwaway containers.
- Rerun the reproduction above against the fix.
- Mutation check in a throwaway copy: remove each `try/catch` and the `checkParticipant` change, and confirm a test fails each time.
- End to end in the real app: send a long message in the browser and confirm the backend stays up. D3 (a) has no UI change, so there's no 360 px or language check to do.

## Risks

- **The first test to confirm:** an unhandled rejection in-process should fail the `node:test` run rather than kill it silently. The mutation check proves this either way.
- **`POST /Chat` stays broken, but no longer crashes.** It uses `createChat`, which reads `req.params`, so it should return 500 on every call. The tests will confirm this. No frontend code calls it.
- **The 256-character DB test depends on the `varchar(255)` column.** If D3's follow-up widens it, that test changes with it.

## Problems found outside this ticket (not fixing them here)

1. The 8 handlers in D2, unverified.
2. `assistantController.parseConversation` also returns `e.message` on a 500.
3. `POST /Chat` is wired to a handler that reads `req.params`, not the request body, which is the likely reason it fails (the error wasn't captured).
4. `MessageModel.text` disagrees across the model and dump (255 characters) and `schema.mysql.sql` (`TEXT`).
5. Other `console.log` calls in `chatController.js` and `chatService.js` log IDs and chat rows.
6. **`updatePrivacy` and `getChatById` can never succeed.** `chatController.js` imports `../models/ChatModel.js`, which exports the model's factory function, not the initialized model, so `ChatModel.findByPk` doesn't exist. On a real database, `PUT /api/v1/chats/:chatId/privacy` for a chat that doesn't exist returns 500, not the handler's 404. No frontend code calls this route, and `getChatById` has no route, but it does mean the `aiAccessAllowed` consent flag can't be changed through the API.

## Changes during implementation

1. **Added `POST` 404 and 403 tests**, after the mutation check showed nothing caught `addMessage` skipping the participant check. The new file has 20 tests.
2. **`updatePrivacy` and `getChatById` tests:** they can't stub the database, because of problem 6 above. They check that the raw `TypeError` no longer reaches the client, and they'll need updating when the import is fixed.

## Results

- **Setup:** Node 22 and MySQL 8 in throwaway containers on a private Docker network, no port published. Fresh import of `database-import-all-in-one.sql`, then `npm run migrate`. The containers have been removed.
- **`npm run verify` with the DB:** 211/211 files parse; **571 tests: 569 pass, 0 fail, 2 skip.** The skips are in other files: `identityGuards` (depends on sample data) and an `upcomingService` case (no `VideoCallInvite` table, which only `sequelize.sync` creates).
- **`npm run verify` without the DB:** 211/211 files parse; **421 tests: 421 pass.**
- **`npm run lint`:** exit 0, no errors or warnings.
- **`chatErrors.http.test.js`:** 20 of 20 pass, 5 runs in a row against MySQL.
- **Reproduction rerun:** all 14 cases keep the process alive. The two controls return 200, and the other 12 return the generic 500.
- **Mutation check:** the fix was broken in 20 ways in a throwaway copy, including removing the protection from each handler, and **every one made a test fail.**
- **In a real browser (Playwright, Chromium), with the real backend (`node src/server.js`) and Vite:** logged in, opened a chat, and sent a short message (200). A 300-character message got a 500, and the same backend process kept running. The text went back in the input. The next message worked. After a reload, both short messages were there and the long one wasn't.
- **Server log:** one line, `[chat] addMessage failed: Data too long for column 'text' at row 1`, with no message text.

**Not run:**

- Passenger or Plesk. The process was started with `node src/server.js`, not `app.cjs` under Passenger, so Passenger's restart behaviour wasn't observed.
- The production `MessageModel.text` column wasn't checked (D3's follow-up).
- Frontend lint, build, and the 360 px and language checks: this task changes no frontend code.
