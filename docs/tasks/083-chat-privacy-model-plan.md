# Plan: Task 083, chat privacy can't be changed: updatePrivacy and getChatById always fail (D6KELE-75)

**Status:** decisions made by the ticket owner (Ryan Walker), 2026-12-02. Branch `task/081-chat-privacy-model`. The task was first numbered 081, which collided with teammate PR #88 (`task/081-tutor-qa`), so the ticket owner renumbered it to 083 on 2026-12-02. The branch keeps its name so PR #87 stays open.

**Ticket:** [D6KELE-75](https://dca-6301.atlassian.net/browse/D6KELE-75) (Bug, Sprint 3). Found during D6KELE-60 / PR #40. **Refs:** `docs/security.md` → "Identity" and "Consent flags", `src/Service/privacyService.js`, `test/chatErrors.http.test.js`.

## Problem (verified in the code)

`src/controller/chatController.js` imports `../models/ChatModel.js`, which exports the model's **factory function**, not the initialized model. So `ChatModel.findByPk` is `undefined`, and:

- `PUT /api/v1/chats/:chatId/privacy` (`updatePrivacy`) always returns the generic 500. `aiAccessAllowed` can't be changed through the API.
- `getChatById` (no route) always returns 500.

No frontend code calls either one (`grep` of `GG/Frontend/src`, 2026-12-02).

Found while reading the code:

- The participant check uses `userId` from the body. The route's `self('body.userId')` guard makes it match the session, but `self()` skips an absent value, and identity should come from `req.user.id` (`AGENTS.md`, `security.md`).
- `chat.aiAccessAllowed = !!aiAccessAllowed`: the string `"false"` turns AI access **on**.
- `getChatById` returns the whole row with no participant check.

## Decisions (Ryan Walker, 2026-12-02)

| # | Question | Decision |
|---|---|---|
| D1 | Which identity does `updatePrivacy` check? | **The session user (`req.user.id`).** `body.userId` becomes optional; when sent, `self('body.userId')` still returns 403 if it isn't the caller |
| D2 | How is `aiAccessAllowed` validated? | **It must be a JSON boolean**, otherwise 400 `{ message: 'aiAccessAllowed must be true or false' }`. No truthy coercion for a consent flag |
| D3 | What happens to the unrouted `getChatById`? | **Fix it and add the participant check** (`req.user.id`), so it's safe if a route is added later. No new route: none is in the specs |

Out of scope (noted): the consent target in `security.md` ("`aiAccessAllowed` becomes true only after **both** participants opt in"). Today either participant sets the flag for the chat, as before.

## Changes

1. `chatController.js`:
   - import `db` from `../models/index.js` (drop the factory import); use `assertParticipant(chatId, req.user.id)` from `privacyService.js`, which already returns the 404 `Chat not found` / 403 `Forbidden: not a participant of this chat` that messages use;
   - `updatePrivacy`: 400 for a non-numeric `chatId` (unchanged) or a non-boolean `aiAccessAllowed`; save; 200 with the same body as before;
   - `getChatById`: the same 400 / 404 / 403, then 200 `{ message: 'OK', data: chat }` as before;
   - an error with `status` 404/403 from `assertParticipant` maps to that status; anything else stays the generic 500 (`serverError`).
2. Docs: `security.md` notes D6KELE-75 under the consent flags.

## Tests (`test/chatErrors.http.test.js`)

Stubbed DB (no database needed), replacing the two tests that only checked the raw `TypeError` didn't leak:

- `updatePrivacy`: a participant gets 200 and the row is saved with the new value (both `true` → `false` and back); the sender or the receiver can do it; without `userId` in the body it still works; a missing chat → 404; a non-participant → 403 and nothing saved; another user's `userId` in the body → 403 (the `self()` guard); `"false"`, `0` and a missing value → 400; a non-numeric `chatId` → 400; a DB failure on save → generic 500 with no error text, and the server answers the next request.
- `getChatById` (fake req/res): 200 for a participant, 404, 403, generic 500.

Real DB (CI): a participant flips `aiAccessAllowed` through the route and the value is in the row afterwards.

## Verification

`cd GG/Backend && npm run verify && npm run lint`, and the DB tests against the Docker MySQL.
