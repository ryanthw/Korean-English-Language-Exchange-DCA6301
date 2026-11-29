# Matching: manual test plan (D6KELE-37)

**Author:** Daniel Lim (with Claude Code) · **Date:** 2026-11-15 · **Epic:** D6KELE-33 · **Branch:** `task/048-matching-qa`

A reusable script for checking the matching experience (Discover → friend request → partners) the way a learner would. Record every run in section H.

**State of `main` (2026-11-15):** D6KELE-30 (one Matchmaking Service with score + reasons) and D6KELE-28 (preferred partner gender) are merged; D6KELE-66 (score/reason cards on Discover) was **dropped** on 2026-11-11. So there is no "before D6KELE-30" build left to baseline against: the first run on today's `main` is the baseline, and the second run happens after this ticket's fixes (section H).

**What the Discover screen does today:** one card at a time; ✕ skips, ♥ sends a friend request, ↺ goes back one card. It shows name, level, languages, badges, interests (shared ones highlighted) and bio. It does **not** show the score or reasons, and has no filters, sort, search or paging, although `GET /api/v1/discover-users` supports `sort`, `learningGoal`, `communicationStyle`, `commitmentLevel`, `commitmentFlex` and `search` (rows marked **API** are checked in DevTools or with the URL).

## Setup

- Both servers running (`docs/development.md`), database migrated.
- A private window per test account (sessions are per browser).
- **Test accounts** (fake data only; `qa+match-<date>-<n>@example.com`). Create them through the signup flow, or with the profile values below:

| Account | Native → learning | Level | Gender / preferred | Learning goal | Communication | Commitment | Interests | Availability (own time zone) | Visibility |
|---|---|---|---|---|---|---|---|---|---|
| **V** (viewer) | English → Korean | Beginner | Male / Female | Conversational fluency | Mixed | 3 | Music, Travel, Cooking | Mon/Wed 19:00–21:00, America/New_York | Show |
| **P1** | Korean → English | Intermediate | Female / none | Conversational fluency | Mixed | 3 | Music, Travel | Tue/Thu 09:00–11:00, Asia/Seoul (= Mon/Wed 19:00–21:00 New York) | Show |
| **P2** | Korean → English | Beginner | Male / none | Travel preparation | Text-heavy | 1 | Sports | none | Show |
| **P3** | English → Korean | Advanced | Female / none | Conversational fluency | Mixed | 3 | Music, Travel, Cooking | Mon/Wed 19:00–21:00, America/New_York | Show |
| **P4** | Korean → English | Intermediate | Other / none | Conversational fluency | Mixed | 3 | Music | none | **Hide** |
| **N** (incomplete) | registered, no profile saved | | | | | | | | |

Expected order for V with no filters (best match): P1 first (language swap + shared goal, style, commitment, interests and ≈ 4 h/week overlap); P3 and P2 below. P3 shares everything but the language swap, so it may still rank above P2 (matching.md: "the score order alone can put same-language candidates first"). P4 never appears.

Mark each step **P** (pass), **F** (fail, with a note) or **–** (not run).

## A. Discover gates

| ID | Steps | Expected |
|---|---|---|
| A1 | Log in as **N**, open `/discover` | "Complete your profile to discover partners." in the current UI language, with a button to the profile form (M1) |
| A2 | As **N**, try to send a friend request (e.g. via `POST /api/v1/addTrueFriend` in DevTools) | 403 `PROFILE_INCOMPLETE` |
| A3 | Log out, open `/discover` | Goes to `/login` |

## B. Who appears

| ID | Steps | Expected |
|---|---|---|
| B1 | As **V**, open `/discover`, click ✕ through every card and note the names | P1, P2, P3 appear; **P4 (hidden) never appears; V never appears** |
| B2 | After **V** and **P1** are friends (C3), reload Discover as V | P1 no longer appears |
| B3 | While a request V → P2 is pending, reload as V and as P2 | P2 doesn't appear for V; V doesn't appear for P2 |
| B4 | No candidates left (after ✕ on every card) | "No more partners to show right now." + Refresh, in the current UI language |
| B5 | **API:** `/api/v1/discover-users?requesterId=<V>` in DevTools → Network | Every row has `score` 0–100 and at least one `reasons` entry |

## C. Friend requests (`MyPartners.tsx`, `/partners`)

| ID | Steps | Expected |
|---|---|---|
| C1 | As **V**, ♥ on P1 | Toast "Friend request sent"; next card |
| C2 | As **P1**, open My Partners | V under "Incoming Requests" with Accept / Decline |
| C3 | P1 clicks Accept | Toast "Request accepted"; V appears under partners for both users |
| C4 | V ♥ on P2; P2 declines | Toast "Request declined"; the request disappears for both; `FriendRequest.blockedUntil` is 24 h ahead (M6) |
| C5 | After C4, V and P2 reload Discover | For 24 h, P2 doesn't appear for V and V doesn't appear for P2. If V re-sends (e.g. from another tab), "You can't send this person a request right now. Try again in 24 hours." (M6) |
| C6 | V and P1 are friends; V removes P1, then tries to re-add P1 | Blocked for 24 h with the same message as C5, in the current UI language (M2) |
| C7 | V ♥ on a card, then ↺ back to it and ♥ again | No duplicate request; "You're already connected with this person or a request is waiting…"; the counter goes up only once (M2, M5) |
| C8 | Network off, ♥ on a card | A clear error toast in the current UI language |

## D. Ranking and reasons (D6KELE-30, D6KELE-28)

| ID | Steps | Expected |
|---|---|---|
| D1 | As **V** (no filters) | Card order matches "Expected order" in Setup |
| D2 | **API:** compare P1's and P2's `reasons` | P1 has `languageSwap`, `learningGoal`, `communicationStyle`, `similarCommitment`, `sharedInterests` (count 2), `availabilityOverlap` (hours ≈ 4); P2 at least `languageSwap` |
| D3 | V sets preferred partner gender = Female in Edit Profile, reloads Discover | Female candidates move up (P1/P3 get `genderPreference`); **nobody disappears** (same set of names as B1) |
| D4 | Remove V's availability, reload | P1 loses only the availability reason; the score is normalized over the other factors (P1 still near the top) |
| D5 | Same pair on Discover, Home dashboard find-partner card and the AI Assistant ("find me a partner") | Same score for the same pair (matching.md acceptance 1). Discover's score is visible only in DevTools |
| D6 | **API:** `sort=name` | Rows in name order |
| D7 | **API:** `learningGoal=Travel preparation` | Only P2; an invalid value → 400 |
| D8 | **API:** `communicationStyle=Mixed`, `commitmentLevel=3&commitmentFlex=0` | Only matching rows |
| D9 | **API:** `search=P1's first name` | Only P1; searching an email finds nobody (names only) |
| D10 | Each Discover card shows at least one human-readable reason (matching.md acceptance 3) | **Not met by design**: D6KELE-66 was dropped, so no screen shows reasons (finding M7) |
| D11 | `cd GG/Backend && node --test test/matchingService.test.js test/matchingWeightsConfig.test.js` (automated, no DB) | Both pass: a changed weight changes the ranking, and the weights come from `profile-matching.json` with no code edits (matching.md acceptance 2) |

## E. Privacy

| ID | Steps | Expected |
|---|---|---|
| E1 | DevTools → Network → `discover-users` response | No `email`, `age`, `password` or `preferred_partner_gender` of other users |
| E2 | As V, open P1's games profile from the Discover card (`/games/profile/<P1>`) | P1's preferred partner gender, email and age aren't shown |
| E3 | `GET /api/v1/discover-users?requesterId=<P1>` while logged in as V | 403 (can't search as someone else) |

## F. Language and layout

| ID | Check | Expected |
|---|---|---|
| F1 | Korean UI on Discover | All labels Korean: 게임 레벨, 언어 레벨 (초급/중급/고급), 관심사, 자기소개 (M3). Interest names and bios stay as stored |
| F2 | 360 px, EN and KO, Discover and My Partners | Card and buttons fully visible, no horizontal scroll, long names and bios wrap |
| F3 | Screen reader / keyboard: Tab to ↺, ✕ and ♥ | They announce "Undo last swipe", "Skip", "Send friend request" (M4) |
| F4 | "Requests sent: N" counter after ♥ | Goes up only when a request succeeds; starts at 0 on each visit (M5) |

## G. Findings from reading the code

"Small" = fixable in this ticket (about half a day at most); "big" = file a Bug on D6KELE-30 (or D6KELE-66 if it's revived). Status as of the `task/048-matching-qa` branch, 2026-11-15; the run confirms the fixes.

| # | Where | Finding | Size | Status |
|---|---|---|---|---|
| M1 | `Discover.tsx` | The profile gate's title shows the server's English message ("Complete your profile before searching for friends.") instead of the bilingual default; other load errors show raw text such as "Request failed with status code 500" | small | **Fixed:** always the `t()` text; the detail goes to the console |
| M2 | `Discover.tsx` | Friend-request errors show the server's English text ("Friend request already pending", "You must wait 24 hours…") | small | **Fixed:** 409, 429, 403 `PROFILE_INCOMPLETE` and no connection map to bilingual messages |
| M3 | `Discover.tsx` | Section labels "LEVEL", "INTERESTS", "BIO" are English-only; "LEVEL" sits right under a "Level: <game level>" line, so the card shows two different levels | small | **Fixed:** "Game level" / "Language level" (with 초급/중급/고급), "Interests", "Bio" in `t()` |
| M4 | `Discover.tsx` | The ✕ and ♥ buttons have no accessible name | small | **Fixed:** "Skip" / "Send friend request" labels and tooltips |
| M5 | `Discover.tsx` | "N matches today" counts ♥ clicks in this visit (not matches), resets on reload, and ↺ then ♥ counts twice and sends a second request | small | **Fixed:** "Requests sent: N", counting only requests that succeeded |
| M6 | `APIController` (decline) | Declining sets status `rejected` with no `blockedUntil`, so the declined person can see you on Discover and ask again immediately; the ticket expects a cooldown after a decline | behavior change | **Fixed** (decided by Daniel 2026-11-15, team to confirm in the PR): declining sets `blockedUntil` 24 h ahead (same as removing a friend); the pair is hidden both ways on Discover and a re-send gets 429 `DECLINE_COOLDOWN` |
| M7 | Discover (D6KELE-66 dropped) | matching.md acceptance 3 ("each recommended partner shows at least one human-readable reason") can't pass in the UI; the API has the reasons | feature | **Open, flagged to the team:** revive D6KELE-66, show one reason line on the card, or reword the acceptance |
| M8 | Discover | No filters, sort, search or paging in the UI although the API supports them | feature | **Open:** out of scope; noted for the team |

## H. Results

One row per run. Build = short commit hash tested.

| Date | Tester | Build | Browser · width | UI language | Steps failed | Notes |
|---|---|---|---|---|---|---|
| | | | | | | |
