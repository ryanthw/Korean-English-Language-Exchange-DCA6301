# User Flows

Key flows for this semester's features. Existing v5 flows (register → create profile → discover → friend request → chat/call/schedule → games) keep working unchanged.

## 1. Login (after task 001)

1. User submits email + password on `/login`.
2. Server verifies the bcrypt hash, creates a session and sets the `HttpOnly` cookie, then returns `{ id, user }`.
3. On app load, the frontend calls `GET /api/auth/me`. 200 → logged in (`userId` from the response). 401 → redirect to `/login`.
4. Any API call that returns 401 later (expired session) → clear auth state and redirect to `/login?expired=1` with a toast.
5. Logout → confirmation dialog (v5) → `POST /api/logout` → cookie cleared → `/login`.

## 2. Practice with the AI Tutor (typed)

1. Sidebar → **AI Tutor** (`/tutor`). If the profile is incomplete (no target language), prompt to complete it.
2. The learner picks a scenario card or **Free conversation**. First visit only: the privacy notice ("processed by Google AI; don't share personal info") → **I understand**.
3. `POST /api/tutor/sessions` → navigate to `/tutor/:id`. The tutor's opening line appears.
4. The learner types and sends. A typing indicator shows. The reply appears (≤ 3 s). The learner's bubble gains a correction underline + "Feedback" expander if there were mistakes. New-word chips appear.
5. Repeat. On **End session** → `POST …/end` → `/tutor/:id/summary` with the recap and XP (confetti on level-up).
6. On a 429 → banner "You've reached today's AI practice limit — try again tomorrow". Input disabled.

## 3. Practice with voice

1. In a tutor session, spoken replies are on by default once the learner uses the mic. A speaker toggle (saved to `voiceEnabled`) mutes them.
2. First mic use: the browser permission prompt + the notice that speech may be processed by the browser vendor.
3. Tap the mic → "Listening…" indicator + live interim text. Tap again or stop speaking → the transcript is **sent automatically** and appears as the learner's chat bubble (Iteration Plan; team decision 2026-10-11).
4. The reply is shown and spoken in the target language. Stop/replay buttons are on the tutor bubble.
5. Unsupported browser / permission denied → the mic is disabled with a tooltip. Typing still works.

## 4. Home Dashboard

1. After login, the user lands on `/home`, which makes one `GET /api/dashboard/summary` request (skeleton loaders while loading).
2. "For you" (top of page): 3–5 recommendation cards, time-sensitive first. Each has a reason, a one-tap action, and a ✕ to dismiss for 24 h.
3. Learning stats: level/XP bar, streak 🔥, words learned, games played, average pronunciation score.
4. Social stats: friends, messages and calls/meetings this week, most active partner.
5. Trends chart with a 7-day / 30-day / all-time toggle. Milestones: recent badges + the next 1–2 with progress bars.
6. "Up next": upcoming meetings (local time, a "Join" button when within 10 min) and pending requests with Accept/Decline.
7. Activity feed: newest first. Clicking an item opens its source (chat, postcards, partners, games). Items are marked read.
8. Quick links to the main sections stay available.
9. New user with no data → friendly empty states pointing to Complete profile / Discover / AI Tutor / Games.
