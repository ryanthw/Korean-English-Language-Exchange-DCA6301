# Task 070: Conversation Starters QA in a real two-person video call (D6KELE-109)

**Jira:** [D6KELE-109](https://dca-6301.atlassian.net/browse/D6KELE-109) (Task, 1 pt) · **Epic:** [D6KELE-97](https://dca-6301.atlassian.net/browse/D6KELE-97) Conversation Starters · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** tasks 068, 069

## Goal

Confirm the starters work in a real call between two people, and that the call itself is unaffected.

## Scope

- **Setup:** two test accounts, one with `native_language = English` and one with `Korean`. Schedule a meeting and join from two browsers or devices (one at 360 px or a phone).
- **Cases:**
  - each user sees starters in their own native language, with the UI in either English or Korean;
  - Next through more than one full category with no repeats;
  - topic chips;
  - Esc and closing;
  - keyboard only;
  - a screen reader announces the new starter (VoiceOver spot-check);
  - reduced motion;
  - audio and video uninterrupted while the pop-up is used (both sides);
  - mute/camera toggles still work while the pop-up is open;
  - no horizontal scroll at 360 px, and the pop-up doesn't cover the remote video;
  - the Chat prompt panel still works (regression).
- Record the results in `docs/tasks/070-conversation-starters-qa-plan.md`.

## Acceptance criteria

1. The test plan is committed with results. Every failure has a Jira bug linked to D6KELE-97.
2. The Korean starters have been reviewed by Dr. Kim, or the review is tracked as a release blocker.

## Refs

`docs/development.md` (Agora setup for local calls) · tasks 068, 069
