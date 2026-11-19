# Task 069: Conversation starter button and pop-up in video calls (D6KELE-108)

**Jira:** [D6KELE-108](https://dca-6301.atlassian.net/browse/D6KELE-108) (Task, 3 pts) · **Epic:** [D6KELE-97](https://dca-6301.atlassian.net/browse/D6KELE-97) Conversation Starters · **Sprint:** 3 · **Owner:** unassigned · **Depends on:** task 068 (bank + helpers)

## Goal

When a call goes quiet, either person can press one button and get something to talk about, shown in their own native language (team decision 2026-11-19).

## Files

- `components/call/ConversationStarterButton.tsx`: a self-contained component, the button plus the pop-up. It keeps its own state, so opening it or pressing Next **never re-renders `AgoraCall`** or touches the Agora tracks. Wrap it in `memo` and give it no props from the call state.
- `components/call/useNativeLanguage.ts`:
  - reads the signed-in user's `native_language` once (`fetchUserProfilePayload(userId)`, `userId` from `useAuth`);
  - normalizes it to `'English' | 'Korean'`;
  - returns the UI language as a fallback while loading or when the field is missing or unknown.
- `AgoraCall.tsx`: render `<ConversationStarterButton />` in the controls row, next to the camera buttons. That's the only change in this file.

## Behavior

- **Button:** a `MessageCircleQuestion` icon, with an accessible name and a tooltip: "Conversation starter" / "대화 주제".
- **Pop-up** (Radix Popover, above the controls, `collisionPadding` so it stays on screen at 360 px):
  - the emoji and the starter text **in the native language only** (`starterText(prompt, nativeLanguage)`), with `lang="en"` or `lang="ko"` on the text;
  - a **Next** button ("Another one" / "다른 주제"), which uses `nextStarter` so starters don't repeat during the call (a `seen` set in a ref);
  - topic chips (ToggleGroup: All + categories, labels via `t()`);
  - a close button.
- **Accessibility:**
  - the new starter is announced in an `aria-live="polite"` region;
  - Esc closes the pop-up and focus returns to the button;
  - it all works by keyboard.
- **Motion:** the text fades in briefly on Next with `FadeIn` (task 052), instant under reduced motion.
- **Layout:** it doesn't cover the remote video. At 360 px the pop-up fits above the controls.
- **Privacy:** nothing is sent to the server or the partner. The starter is only on this user's screen; they say it out loud.

**Out of scope:**
- showing the starter to the partner, or sending it to chat;
- any LLM call or analytics;
- the Chat prompt panel (unchanged).

## Acceptance criteria

1. An English-native user sees English starters and a Korean-native user sees Korean starters, whatever the UI language. With no native language set, the UI language is used.
2. Opening the pop-up, pressing Next 20 times and closing it doesn't interrupt audio or video. Check that local and remote video keep playing and that no Agora re-join shows in the console.
3. No starter repeats until the whole pool (or category) has been shown.
4. Keyboard only: open, Next, a topic chip, Esc all work, and focus returns to the button.
5. `cd GG/Frontend && npm run lint && npm run verify` pass (no new type errors). Checked in the browser in English and Korean at 360 px wide with no horizontal scroll, and with reduced motion on. Uses `components/ui/*` and theme tokens only.

## Refs

`components/AgoraCall.tsx` (controls: mute, camera, restart preview, hang up) · `src/api/profileApi.ts` (`fetchUserProfilePayload`) · `components/ui/popover.tsx` · `components/motion/*`
