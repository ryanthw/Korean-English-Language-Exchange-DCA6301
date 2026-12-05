# Signup flow: manual test plan (D6KELE-34)

**Author:** Daniel Lim (with Claude Code) · **Date:** 2026-11-15 · **Epic:** D6KELE-33 · **Branch:** `task/047-signup-qa`

A reusable script for walking the signup flow the way a new user would. Run it before the final demo and again after any change to the flow (re-run section C after D6KELE-28 changes the profile form). Record every run in section H.

**Flow under test (as built on `main`, 2026-11-15):** `/register` (`Register.tsx`) → `/create-profile` (`CreateProfile.tsx`) → `/home` (since 2026-11-29, C9) → availability (`Schedule.tsx`); then `/edit-profile` and `/view-profile`. Registering starts a session, so the learner does not see `/login` in between. `Login.tsx` sends a learner with an incomplete profile to `/create-profile` and a complete one to `/home`.

> The ticket lists the order as profile → availability → `/home`. Availability is reached from the Schedule screen, not as a signup step. **Decided 2026-11-29 (ticket owner):** saving a new profile goes to `/home` (step C9; it went to `/discover` before).

## Setup

- Both servers running (`docs/development.md`): backend on 8080, frontend on Vite. Database bootstrapped and migrated.
- A fresh browser profile (or a private window) per run, so no old session cookie is present.
- Test accounts: use `qa+<date>-<n>@example.com` addresses so they're easy to find and delete afterwards. Never use a real person's email.
- Language toggle: run the whole script once with the UI in English and once in Korean.
- Widths: 360 px (DevTools device toolbar, "Responsive" 360 × 740) and desktop (≥ 1280 px).

Mark each step **P** (pass), **F** (fail, with a note), or **–** (not run).

## A. Register (`/register`)

| ID | Steps | Expected |
|---|---|---|
| A1 | Happy path: name "Alex Kim", new email, password `Passw0rd!`, same confirmation, tick terms, Create Account | Lands on `/create-profile`; no error |
| A2 | Name with one word: "Alex" | Accepted; lands on `/create-profile` with "Alex" pre-filled (F1) |
| A3 | Korean name without a space: "김민수" | Accepted, same as A2. Korean names are usually written without a space, so this is the normal case for Korean learners (F1) |
| A4 | Korean name with a space: "김 민수"; Korean in the email field is rejected by the browser | Accepted; name shows correctly on `/create-profile` |
| A5 | Paste a very long name (300 characters) | The field stops at 100 characters; no raw server or database error (F3) |
| A6 | Duplicate email (the one from A1) | "An account with this email already exists. Try signing in instead." in the current UI language (F2) |
| A7 | Duplicate email with different case (`QA+…@Example.com`) | Treated as a duplicate |
| A8 | Password of 7 characters | Browser blocks it ("at least 8") before submitting |
| A9 | Passwords that don't match | "Passwords do not match" in the current UI language |
| A10 | Terms not ticked | "Please agree to the terms…" in the current UI language |
| A11 | Empty fields | Browser's required-field prompt on the first empty field |
| A12 | Click Create Account twice quickly | The button greys out and reads "Creating account…"; one account only (F5) |
| A13 | Backend stopped, submit | "Can't reach the server. Check your connection and try again." in the current UI language (F2) |
| A14 | "Terms of Service" / "Privacy Policy" links | Open the documents. Known failure: they are `href="#"` (F6, Bug D6KELE-82) |
| A15 | Keyboard only: Tab through every field, toggle password visibility, tick terms with Space, submit with Enter | Every control reachable in order, visible focus, the eye buttons announce what they do (F7) |

## B. Log in (`/login`)

| ID | Steps | Expected |
|---|---|---|
| B1 | Log out, log in with the A1 account before finishing the profile | Lands on `/create-profile` |
| B2 | Log in with a completed account | Lands on `/home` |
| B3 | Wrong password; unknown email | "Email or password is incorrect." in the current UI language, the same for both (the API response is identical too since F8 was fixed) |
| B4 | Open `/login?expired=1` | Toast "Your session expired…" in the current UI language |

## C. Create profile (`/create-profile`)

Run C1–C8 twice: once as a **Korean-target** learner (native English, learning Korean) and once as an **English-target** learner (native Korean, learning English).

| ID | Steps | Expected |
|---|---|---|
| C1 | The name from registration is pre-filled | Matches what was typed on `/register` |
| C2 | Click Continue with nothing filled in | Red highlights on name, age, gender, profession, learning goal, communication style and interests, plus the toast "Please complete the highlighted fields" |
| C3 | Fill every required field, pick 2 interests, add a bio with Korean text and an emoji | Saved; goes to `/home` |
| C4 | Preferred partner gender (D6KELE-28): pick each option once across runs | Saved; shows on `/view-profile` |
| C5 | MBTI, zodiac, visibility, time zone, commitment: optional fields left empty | Saves without them |
| C6 | Age 0, negative, 150, letters | 0/negative blocked; record what happens for 150 and letters |
| C7 | Profile photo upload (small JPG) and a too-large file | Photo shows; large file gives a clear message |
| C8 | In Korean UI: every label, option and message is Korean | (F4: the dropdown options — learning goal, communication style, profession, visibility… — are English-only arrays in `CreateProfile.tsx`) |
| C9 | After saving | Lands on the Home Dashboard (`/home`); Back doesn't return to the form |
| C10 | Interests save (re-check the D6KELE-53 production 403) | No "Could not save interests" toast; interests show on `/view-profile`. Run this one on the deployed site too |
| C11 | Reload `/create-profile` after saving | Goes to `/home` (profile already complete) |

## D. Incomplete-profile gates

Use an account that registered but stopped before saving the profile.

| ID | Steps | Expected |
|---|---|---|
| D1 | Open `/discover` | The API returns `PROFILE_INCOMPLETE`; the page shows a helpful prompt with a link to finish the profile, not an error |
| D2 | Open the AI Tutor (`/tutor`) | "Complete your profile" prompt (after D6KELE-15 merges) |
| D3 | Open `/home` | Dashboard empty states, no errors or spinners that never stop |

## E. Session

| ID | Steps | Expected |
|---|---|---|
| E1 | Refresh on `/create-profile`, `/home`, `/edit-profile` | Still logged in, same page |
| E2 | Open the app in a second tab | Logged in there too |
| E3 | Log out in one tab, then click something in the other | The other tab goes to `/login` on its next API call |
| E4 | After logout, open `/home`, `/discover`, `/edit-profile`, `/tutor` directly | Each goes to `/login` |
| E5 | Browser back button after logout | Doesn't show private data from before |

## F. Availability, edit and view profile

| ID | Steps | Expected |
|---|---|---|
| F1 | Open the Schedule screen, set availability for two days, leave and come back | Saved (autosave, task 038) |
| F2 | `/edit-profile`: change target language, level, interests and bio (Korean text), save | Saved; `/view-profile` shows the new values |
| F3 | `/edit-profile` in Korean UI | All labels and options Korean (same as C8) |
| F4 | `/view-profile` at 360 px | No text cut off or overlapping; long name from A5 wraps |

## G. Layout and accessibility (every screen above)

| ID | Check | Expected |
|---|---|---|
| G1 | 360 px, English | No horizontal scroll, buttons fully visible, nothing overlaps |
| G2 | 360 px, Korean | Same; longer Korean labels wrap cleanly |
| G3 | Desktop browser (Chrome) | Layout centred, no stretched fields |
| G4 | Keyboard only, register → profile saved | Possible without a mouse (dropdowns, interest chips, Continue) |

## Findings from reading the code (confirm in the first run)

These are what the code suggested would fail. "Small" = fixable in this ticket (about half a day at most); "big" = file a Bug. Status as of the `task/047-signup-qa` branch, 2026-11-15; the run confirms the fixes.

| # | Where | Finding | Size | Status |
|---|---|---|---|---|
| F1 | `Register.tsx` + `userController.handleRegister` | A name without a space ("Alex", "김민수") was split into first name + empty last name, and the server rejected it with "First name and last name are required." (English only). The profile form already accepted one-word names | small; changes what the register API accepts | **Fixed** (decided by Daniel 2026-11-15, team to confirm in the PR): the server now requires only a first name; the last name may be empty |
| F2 | `Register.tsx`, `Login.tsx` | Fallback messages were not translated ("Registration failed.", "Cannot reach API…", "Server error. Is the backend running on port 8080?"), and server messages ("User already exists") were shown in English | small | **Fixed:** bilingual messages for duplicate email, wrong email/password, no connection, invalid details and anything else; the technical detail goes to the browser console |
| F3 | `userController.handleRegister` | Names longer than the 255-character column caused a database error whose raw text was shown to the learner | small | **Fixed:** `maxLength={100}` on the name input; the server answers 400 above 255 characters |
| F4 | `CreateProfile.tsx`, likely `EditProfile.tsx` | Dropdown option labels are English-only arrays, so Korean UI shows English options | small–medium (≈ 30 labels; Korean wording needs Dr. Kim's review) | **Fixed** in task 086 ([D6KELE-117](https://dca-6301.atlassian.net/browse/D6KELE-117)) for Create and Edit Profile; MBTI and UTC stay as codes. `ViewProfile.tsx` still shows the stored English values |
| F5 | `Register.tsx`, `Login.tsx` | No "submitting" state; a double click could send two requests | small | **Fixed:** the button is disabled and says "Creating account…" while the request runs |
| F6 | `Register.tsx` | Terms of Service / Privacy Policy links go nowhere (`href="#"`) | big (needs the documents) | **Bug D6KELE-82**, flagged for the demo |
| F7 | `Register.tsx`, `Login.tsx` | Labels weren't linked to their inputs, the eye buttons had no accessible name, no `autoComplete` hints, the error box wasn't announced | small | **Fixed:** `htmlFor`/`id`, bilingual `aria-label` + `aria-pressed` on the eye buttons, `autoComplete`, `role="alert"` on the error |
| F8 | `userService.handleUserLogin` | The login message is the same for an unknown email and a wrong password, but `errorCode` differs (1 vs 3), so the response still reveals which emails have accounts | small, but security behavior | **Fixed** in task 085 ([D6KELE-118](https://dca-6301.atlassian.net/browse/D6KELE-118)): every failed login now returns `errorCode` 1. Response timing and registration's "User already exists" still reveal it |
| F9 | `Login.tsx` | "Forgot password?" is `href="#"` and "Remember me" does nothing | big (no reset flow exists) | **Open:** noted on Bug D6KELE-82 |

## H. Results

One row per run. Build = short commit hash of the frontend that was tested.

| Date | Tester | Build | Browser · width | UI language | Target language | Steps failed | Notes |
|---|---|---|---|---|---|---|---|
| | | | | | | | |
