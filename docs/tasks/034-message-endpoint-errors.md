# Task 034 — Message and chat endpoints must not crash the server

| | |
|---|---|
| Source | Jira **D6KELE-60** "Message endpoints crash the server when a database call fails (no error handling) - Backend". Found during D6KELE-21 / PR #25 |
| Specs | [security.md](../security.md) → chat and message access; [development.md](../development.md) → "Writing tests" |
| Owner | Davis Ryan |
| Branch | `task/034-message-endpoint-errors` |
| Plan | [034-message-endpoint-errors-plan.md](034-message-endpoint-errors-plan.md) |
| Depends on | Nothing. Branches from `main` |

## Why

`messageController.addMessage` and `findMessages` are `async` handlers with no `try/catch`. Express 4.17 doesn't catch errors from async handlers and the app has no `unhandledRejection` handler, so a rejected database call ends the Node process. Every in-flight request fails, and repeating the request takes the backend down again.

## Scope

**In scope (from the ticket)**

1. Wrap the message handlers in `try/catch`: `addMessage`, `findMessages` and `findMessage` (no route uses it). Return `500 { message: 'Internal server error' }` and log the error server-side, never sending it to the client.
2. Check `chatController.js`'s other handlers for the same gap (see plan D1).
3. HTTP tests that make `db.MessageModel.create` and `findAll` throw, then check for a 500 and that the server answers the next request.

**Out of scope:** a process-level safety net, which the ticket calls a separate decision (plan D2). Controllers other than these two. Schema changes (plan D3).

## Acceptance criteria (from the ticket)

1. A failing message insert or read returns 500 with no error details, and the server keeps running.
2. A normal send and read behave exactly as before (status, response shape, and D6KELE-21's chat activity writer).
3. BE checks: `cd GG/Backend && npm run verify && npm run lint` pass with no new warnings.
