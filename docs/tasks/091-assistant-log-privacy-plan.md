# Task 091: the AI Assistant stops logging users' messages (D6KELE-122, logging slice)

Jira: [D6KELE-122](https://dca-6301.atlassian.net/browse/D6KELE-122). **Only the logging part ships in the final release.** The rest of D6KELE-122 (calls through `llmGateway`, history in MySQL) is deferred until after it (ticket owner, 2026-12-05). **Stacked on task 090 (PR #100), which is stacked on 089 (PR #99)**: all three change `aiAssistantController.js`. Merge #99 → #100 → this one.

## Problem

The server log (Plesk logs) recorded, for every AI Assistant request:

- the whole request body and the message text (twice);
- the partner-search criteria, and the partner-matching and scheduling results (other users' names and profiles);
- the name the user typed for scheduling, and the matched user's full name (`scheduleMeeting.js`).

`docs/security.md` keeps personal data out of logs.

## Change

- `aiAssistantController.js`: removed the request-body, message, chatId, criteria and tool-result logs. The "Calling <tool> for user <id>" lines stay, with ids only.
- `mcp/tools/scheduleMeeting.js`: two log lines keep the ids and drop the names.
- Error logs are unchanged (needed for support). The SDK's error text may quote part of a request in rare cases; that is accepted for the release.

## Tests

`GG/Backend/test/assistantLogPrivacy.test.js` (no MySQL, no Gemini: `fetch` is stubbed to fail):

- a chat request with a marker message: no captured log line contains it;
- a source check: no `console.*` call in the two files passes the body, the message, names, criteria, chatId or a tool result (string text is ignored, `${…}` is checked).

Both fail on the old code.

## Deploy impact

None: no migration, env var or dependency change.
