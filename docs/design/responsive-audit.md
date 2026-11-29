# Responsive audit (task 053, D6KELE-89)

A re-runnable checklist for screen clipping, sideways scroll and unreachable controls. Task 058 adds a dark-mode column.

**Status:** all rows pass after task 053's fixes (2026-11-22), except the two device rows in "Manual rows" that the ticket owner deferred (D2) and waived for AC1 on 2026-11-24 (D4 in the task 053 plan). Re-run this audit after any layout change.

## How to run it

1. Start both servers (`docs/development.md` → "Running locally") and sign in as a local test user **with a completed profile and some data**: a partner, a chat with a long unbroken word and a URL, a postcard, a meeting, a few game results, a live and a completed tutor session. An empty account hides most of the data-driven layouts, and the chat and call bugs below only showed up with data.
2. On any page of the app, paste the harness below into the DevTools console. It loads each route in a same-origin iframe at an exact size, so the browser window size doesn't matter.
3. `await audit(['/home', '/discover'], 'en')`, then the same call with `'ko'`. The harness switches language with the dev-only `lm_lang_dev` override (task 073), so run it against `npm run dev`, not a production build. Anything it reports is a candidate. Confirm it by eye at that size (DevTools device toolbar).
4. Modals, dialogs and the on-screen keyboard can't be reached by the harness. Check those rows by hand (see "Manual rows").

What counts as a failure:

- **Sideways scroll:** the document, or a scroll container that isn't meant to scroll sideways (anything without `overflow-x-auto`), is wider than the viewport.
- **Cut off:** a button, link or input sits outside the viewport horizontally, or is clipped by an `overflow-hidden` ancestor.
- **Unreachable:** a heading or control sits above the top of its scroll container (negative `top` that scrolling can't reach). This is the `flex items-center justify-center` + overflow bug.
- Controls hidden behind the bottom nav only count if they stay hidden **after scrolling to the end**.

<details><summary>Harness (paste into the console)</summary>

```js
window.audit = async (routes, lang, sizes = [[360,800],[390,844],[768,1024],[1024,768],[1280,800],[1440,900],[1280,650],[740,360],[844,390]]) => {
  localStorage.setItem('lm_lang_dev', lang); // dev-only override over the profile language (task 073)
  const out = {};
  for (const route of routes) for (const [w, h] of sizes) {
    const f = Object.assign(document.createElement('iframe'), { src: route });
    f.style.cssText = `width:${w}px;height:${h}px;position:absolute;left:-9999px;border:0`;
    document.body.appendChild(f);
    await new Promise(r => setTimeout(r, 3000));
    const d = f.contentDocument, win = f.contentWindow, issues = [];
    if (d.documentElement.scrollWidth > w) issues.push(`document +${d.documentElement.scrollWidth - w}px`);
    for (const el of d.body.querySelectorAll('*')) {
      const cs = win.getComputedStyle(el);
      if (cs.overflowX !== 'visible' && cs.overflowX !== 'hidden' && !/overflow-x-(auto|scroll)/.test(el.className)
          && el.scrollWidth > el.clientWidth + 1) issues.push(`sideways scroll +${el.scrollWidth - el.clientWidth}px in ${el.className}`);
      if (/^(H1|H2|BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
        const b = el.getBoundingClientRect();
        if (!b.width) continue;
        if (b.right > w + 1 || b.left < -1) issues.push(`off-screen: ${el.tagName} "${el.textContent.trim().slice(0, 30)}"`);
        if (b.top < -1 && b.bottom > -2000) issues.push(`above the top (top=${Math.round(b.top)}): ${el.tagName} "${el.textContent.trim().slice(0, 30)}"`);
      }
    }
    if (issues.length) out[`${route} ${lang} ${w}x${h}`] = [...new Set(issues)];
    f.remove();
  }
  localStorage.removeItem('lm_lang_dev');
  return out;
};
```
</details>

## Results: routes

Sizes: 360×800, 390×844, 768×1024, 1024×768, 1280×800, 1440×900, **short** 1280×650, **landscape phone** 740×360 and 844×390. Every cell is checked in **EN and KO**. ✅ = passes after the fixes; the "Found / fixed" column records what failed before.

| Route | 360 | 390 | 768 | 1024 | 1280 | 1440 | short | land | Found / fixed |
|---|---|---|---|---|---|---|---|---|---|
| `/login` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **L1:** heading started above the top (−29 px at 740×360). Fixed |
| `/register` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **L1:** heading + first fields unreachable (−131 px at 740×360). Fixed |
| `/home` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Header title/subtitle truncate by design at ≤ 390 |
| `/create-profile` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Checked with a profile-less account (with a profile it redirects to `/home`) |
| `/view-profile` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `grid-cols-4` game stats checked with seeded stats |
| `/edit-profile` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | |
| `/discover` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Known v5 clipping **not reproduced** (also 320×568, 1024×600) |
| `/partners` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | With one partner |
| `/games` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **L1:** heading + "Lv / View profile" card unreachable (−106 px at 740×360). Fixed. `grid-cols-4`/`grid-cols-3` fine with stats |
| `/games/profile`, `/games/profile/:userId` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | |
| `/schedule` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **S1:** at 320 px (below spec) the week toolbar overflowed 23 px. Fixed (D1) |
| `/postcards` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | With one received postcard |
| `/tutor` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | |
| `/tutor/vocabulary` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | |
| `/tutor/:sessionId` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Live session with replies. On-screen keyboard: M6 |
| `/tutor/:sessionId/summary` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Completed session |
| `/chat/:partnerId` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **C1:** a long word or URL pushed the message list 276 px sideways at 360. Fixed (`break-words`). On-screen keyboard: M6 |
| `/call/:meetingId` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **C2 (EN):** the 4 call buttons didn't wrap; Mute and End call were off-screen at 360/390. Fixed. Layout only; a real call is M9 |

## Manual rows: modals, dialogs, devices

Modals were opened by script at 740×360, 844×390 and 360×640, and every control in each one was scrolled into view.

| ID | Where | Result |
|---|---|---|
| M1 | Translator (`Translator.tsx`) | **Was failing:** Close was 26 px above the top and Translate below the bottom at 740×360. Fixed: the panel is capped at the viewport and its body scrolls under a fixed header |
| M2 | Opened postcard (`PostcardHub.tsx`) | **Was failing:** both header buttons were above the top and "Translate message" was below the bottom at 740×360. Fixed: capped panel with its own scroll |
| M3 | Games challenge / team modals | Passed with one partner. Capped anyway, because the challenge modal lists every partner and grows with each one |
| M4 | AI Assistant, logout (shell and profile), delete-profile confirm | ✅ already capped or short |
| M5 | Schedule partner-availability modal | ✅ `overflow-y-auto` overlay + `my-auto` panel (the pattern the fixes copy) |
| M6 | Chat / Tutor composer with the on-screen keyboard | **Not checked (D2, deferred).** Needs a real iOS/Android device; DevTools can't emulate the keyboard |
| M7 | Schedule hover tooltips (`whitespace-nowrap`) | Hover-only, so not reachable on touch. Not a clipping issue at the audited sizes; recheck if they become important |
| M9 | A live Agora call on a short landscape phone | **Not checked (D2, deferred).** Needs two people in a call |
