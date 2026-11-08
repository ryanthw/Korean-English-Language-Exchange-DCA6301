# Task 032 plan — Voice: browser support for speech-to-text and text-to-speech (research)

Status: **agent-proposed, waiting for review by the ticket owner (Daniel Lim).** No spike page or doc written yet. D1–D7 need a decision; the recommendation is marked. **D1 needs your answer (which devices you can use).**

Task: [032-voice-browser-support.md](032-voice-browser-support.md) · Jira D6KELE-9

## What we know today (findings)

1. **The decision is made; this task only verifies it.** voice.md: Web Speech API in the browser, server gets text only, HTTPS required (localhost allowed in dev). Supported for voice input: Chrome, Edge, Safari desktop and mobile; TTS where a ko-KR/en-US voice exists; Firefox typing only (team decision 2026-10-11).
2. **The interface D6KELE-20 builds is fixed** (voice.md → Voice I/O Module): `isSttSupported`, `startListening(lang, onInterim)`, `stopListening(): { transcript, durationMs }`, `speak(text, lang)`, `cancelSpeech`, `onSilence(cb)`. The findings must say how to implement each of these on every browser (settings, prefixes, workarounds), not change it.
3. **The mic notice** (security.md) says "In some browsers (such as Chrome), this happens on the browser company's servers." Chrome and Edge are documented to send audio to Google / Microsoft cloud services; Safari uses Apple's speech recognition, which may be on-device or server-side depending on OS version and language. The doc checks this per browser and proposes copy changes if needed (Korean goes to D6KELE-64).
4. **The budget:** ≈ 5 s from end of speech to the start of the spoken reply, of which the tutor reply is ≤ 3 s. So STT finalization + TTS start must fit in ≈ 2 s, plus network. The tutor reply time isn't measurable here (D6KELE-12 / PR #31 is open); the doc uses the gateway's measured or estimated time and says so.
5. **This machine** is Windows with Chrome and Edge, and no microphone access for me. I can write and serve the page, but **someone has to speak into each device.** Safari (macOS and iOS) needs Apple hardware.
6. **Phones block the mic on plain HTTP over the LAN** (secure context required). `http://localhost` works only on the computer serving the page. Phones need an HTTPS URL.

## Decisions

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Who runs which device** (finding 5) | You run every device you have; I build the page and write the doc from your results. Devices you don't have are borrowed from teammates (they run the same page and paste the same results block) | **You say which of these you can use:** Windows PC (Chrome, Edge, Firefox) ✔ here · Mac (Safari, Chrome) · iPhone (Safari) · Android (Chrome). Missing ones go to a teammate; the doc records who ran what. Everyone uses the same sentences (D3), but the ticket's "same speaker" applies only within a device's run, which I'll note |
| D2 | **Spike page form and hosting** | (a) One standalone HTML file (no build, no dependencies), kept outside the repo in my scratchpad, served from this PC; phones reach it through a free temporary HTTPS tunnel (`npx localtunnel` or a Cloudflare quick tunnel, no account) while you test. (b) A hidden dev-only route in the React app. (c) Commit the page to the branch and delete it before merge | **(a)**: the ticket says local only, not merged; a plain file runs on every browser without our build, and the tunnel gives phones HTTPS. The tunnel serves only that one static page and is shut down after the runs |
| D3 | **Test sentences** | (a) I draft 5 Korean, 5 English, 5 mixed sentences at beginner–intermediate level, covering numbers, a question, a proper noun and an English loanword; they go in the doc's appendix and on the page. (b) You write them | **(a)**, short (≤ 12 words / ≤ 20 syllables) so each run is quick. You or a Korean-speaking teammate can swap any before the runs |
| D4 | **How results are captured** | (a) The page logs every event with timestamps and has a **"Copy results"** button that produces a Markdown block (device, browser + version, OS, voices found, per-sentence transcript, timings, errors); you paste it back here or into a file. (b) You fill a table by hand | **(a)**: fewer transcription mistakes, and timings come from the browser clock |
| D5 | **Latency method** | STT: `speechend` → final `result` (and → `end`). TTS: `speak()` call → `utterance.start`. Each measured on 3 sentences per language, reported as median and max. End-to-end ≈ 5 s is then an **estimate**: STT finalization + measured/estimated tutor reply + TTS start | As described. The doc states clearly what was measured and what was estimated, and what eats the budget (AC2) |
| D6 | **What this PR changes besides the new doc** | (a) Only the new doc and a link from voice.md. Proposed changes (supported browsers, notice copy, interface additions) go in the doc as `TODO(team)` items and are posted to the team; voice.md / security.md change in a follow-up once agreed. (b) Also edit voice.md / security.md in this PR | **(a)**, as AC4 asks ("updated once it's agreed"). If the team agrees quickly during review, I'll fold the agreed edits into this PR before merge |
| D7 | **Order and timing** (target was 2026-11-06) | (a) Today: page + doc skeleton + sentences; you run the Windows browsers right away (they're here); then phones/Mac as soon as you or teammates can; I fill the doc as results arrive and open the PR when every device is in. Meanwhile D6KELE-20 starts from the voice.md interface. (b) Wait for all devices before writing anything | **(a)**: the desktop results already answer most of D6KELE-20's questions, so it isn't blocked on the phones |

## Implementation details (my call, listed for the report)

- **Spike page** (`voice-spike.html`, scratchpad): sections STT, TTS, Latency, Mixed. Language selector (ko-KR / en-US); "Start" / "Stop" buttons; live interim text; an event log (`start`, `audiostart`, `soundstart`, `speechstart`, `speechend`, `soundend`, `audioend`, `result` (interim/final), `nomatch`, `error` + code, `end`) with `performance.now()` timestamps; the settings under test as checkboxes (`continuous`, `interimResults`, `maxAlternatives`). TTS: list of voices by language (name, `lang`, `localService`, `default`), a voice picker, speak a short / a ~40 s text (the 15 s cut-off test), Cancel, and timing of `start` / `end` / `error`. Environment line: user agent, `isSecureContext`, which constructor exists.
- **Doc** `docs/research/voice-browser-support.md`, in the style of `llm-options.md` (status line, question, answer up front): support matrix; latency table; quirks → workaround for D6KELE-20; recommended recognition settings; voice-selection rule (e.g. exact `lang` match, prefer non-default natural voices by name list, fall back to any `ko`/`en` voice, else `isTtsSupported(lang) = false`); error code → EN/KO user message table for D6KELE-31; mixed-language results; notice-copy check; `TODO(team)` proposals; appendix with sentences and raw result blocks.
- Background facts I add from vendor documentation (MDN, Chrome/Apple/Microsoft docs) are cited with links and marked "documented", separate from what we measured.

## Steps

1. Branch, this plan, and (after approval) the spike page + doc skeleton + sentences.
2. Serve the page; you run Chrome, Edge and Firefox on this PC (localhost), paste results.
3. Tunnel for phones / Mac; you or teammates run Safari macOS, Safari iOS, Chrome Android, paste results.
4. Fill the doc: matrix, latencies, quirks, settings, voice rule, error table, notice check, proposals.
5. Post the proposals to the team (Jira comment on D6KELE-9 + PR), open the PR, update voice.md once agreed.

No code, so no lint/verify run is required; the PR only adds Markdown.

## Risks

- **Devices:** Safari needs Apple hardware; if nobody on the team has a Mac, the matrix records "not tested" for Safari macOS and the team decides whether that's acceptable for the demo.
- **Results vary** by OS voice packs (e.g. Windows without the Korean language pack has no ko-KR local voice). The doc records the voice list per device and what to tell users.
- **Tunnel exposure:** the temporary HTTPS URL is public while open; it serves only the static page (no data, no backend) and is closed after the runs.
