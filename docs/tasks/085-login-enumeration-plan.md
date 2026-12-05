# Task 085: failed logins must not reveal which emails have accounts (D6KELE-118)

Jira: [D6KELE-118](https://dca-6301.atlassian.net/browse/D6KELE-118) (Bug). Found as **F8** in `docs/qa/signup-test-plan.md` (D6KELE-34). Security behavior: `docs/security.md`.

## Problem

`POST /api/login` sent the same message for every failure, but `userService.handleUserLogin` set a different `errorCode` for each case: 1 for an unknown email, 2 if the account row was deleted between the two lookups, 3 for a wrong password. Any client could tell whether an email is registered.

## Change

- `GG/Backend/src/Service/userService.js`: all three failure paths return the same `{ errCode: 1, errMessage: "Invalid username or password!" }` through one `loginFailure()` helper. Success and the controller are unchanged.
- No frontend change. `Login.tsx` only checks `errorCode !== 0 || id == null` and shows "Email or password is incorrect." for every failure. No test asserted 2 or 3 for login.

## Decisions (Ryan Walker, ticket owner, 2026-12-02)

1. **Response for every failed login: HTTP 200, `errorCode: 1`, message "Invalid username or password!"** (today's unknown-email response). A 401 was rejected: the shared `http` client throws on 401, so `Login.tsx` and the session-expired handling would need changes right before the final deploy.
2. **No dummy bcrypt comparison for unknown emails.** Response time still differs (bcrypt runs only when the email exists), so a timing attack can still tell registered emails apart. Accepted for now.

## Known limits (out of scope)

- Registration still answers "User already exists" for a taken email, so enumeration is only **partly** closed. That's normal for signup.
- The timing difference above.
- The login rate limit in `docs/security.md` (5 failures / 15 min) would limit both.

## Tests

- `GG/Backend/test/loginEnumeration.http.test.js` (new, no MySQL): stubs `UserAccount.findOne` and checks that unknown email, wrong password and vanished row give identical status, body and no session cookie. It fails on the old code (`errorCode: 3`).
- `GG/Backend/test/auth.http.test.js` (MySQL, when `DB_HOST` is set): a wrong password for a real account and an unknown email give identical responses.

## Deploy impact

None: no migration, env var, dependency or smoke-test change.
