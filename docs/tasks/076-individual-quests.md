# Task 076: Individual quests have no page and never progress, but the dashboard recommends them (D6KELE-80)

**Jira:** [D6KELE-80](https://dca-6301.atlassian.net/browse/D6KELE-80) (Bug, Frontend/Backend) · **Owner:** Daniel Lim · **Reporter:** Ryan Walker · **Refs:** `docs/features/home-dashboard.md` → Recommendations, rule 8 · `docs/tasks/005-recommendations-plan.md` (Q2) · `docs/data-model.md` (Games: `Quest`, `UserQuestProgress`)

This file summarizes the Jira ticket so the repo has the scope. The full reproduction and reasoning are on the ticket, and Jira wins if they disagree.

## Summary

The backend has a complete individual quest system: tables, API, XP rewards, activity-feed events and dashboard rule 8. The current frontend has **no screen that shows individual quests**, and **nothing advances them**.
- The old CRA `questService.js` read `GET /api/quests/user/:userId` and posted `/api/quests/user/increment` after every game. It was deleted in `10220e4`, and no page replaced it.
- Rule 8's "See quest" opens `/games`, which never mentions quests.
- Solo games post only to `POST /api/games/submit`, which never touches `UserQuestProgress`. The code that advances quests (`/api/quests/user/increment` and `gameLogicRoutes`' per-game `/submit`) has no frontend caller.

## Recommended fix (from the ticket)

1. **Frontend (required):** a Quests view on the Games page listing each individual quest: title, description, game type, `progress / goal` with a bar, XP reward, reset type, and completed state. Data comes from `GET /api/quests/user/:userId` through `api/questsApi.ts`. The rule 8 card opens it, each quest has a "Play" button that starts its game type, and the results screen can show quest progress. Bilingual, `components/ui/*`, EN/KO at 360 px.
2. **Backend:** `POST /api/games/submit` advances the user's individual quests for that `gameType` and for "any game" (`gameType = NULL`), through one shared service (e.g. `Service/questService.js`) that `questRoutes` uses too. The result goes in the submit response, and api.md is updated. Reset and XP rules stay identical to `shouldReset` and `recommendationService.questNeedsReset`.
3. **Clean-up / decide:**
   - The three unused per-game `/submit` routes in `gameLogicRoutes.js`: remove them, or keep one implementation behind the shared service.
   - **Team decision:** should solo play also advance the player's team quests?
   - Note in api.md that `GET /api/quests/user/:userId` writes rows on read.

## Acceptance criteria

1. The Games page has a Quests view listing the user's active individual quests with progress, reward and completed state. The dashboard's quest card opens it.
2. Finishing a solo game of type X advances every active individual quest for X, and every "any game" quest, exactly once. Completing a quest awards its XP once, records `quest_completed` in the activity feed, and removes it from the dashboard card (the next open quest, if any, is shown).
3. The first Term Matching game by a new user completes "First Term Match", and the card no longer shows it.
4. HTTP tests: `/api/games/submit` advances the matching quests, doesn't advance other game types' quests, doesn't pay twice for a permanent quest, and handles daily resets. Plus a test that the rule 8 card disappears after completion.
5. EN/KO at 360 px. **[BE checks]** and **[FE checks]**.
