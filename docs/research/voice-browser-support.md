# Voice: browser support for speech-to-text and text-to-speech (D6KELE-9)

**Status:** draft for review — Chrome STT and TTS results in · **Author:** Daniel Lim (with Claude Code) · **Date:** 2026-11-08, updated 2026-11-15 · **Epic:** D6KELE-1 · **Task:** [032](../tasks/032-voice-browser-support.md)

**Question:** Does the browser Web Speech API (`SpeechRecognition` + `speechSynthesis`, DDD Table 3 / [voice.md](../features/voice.md)) work on the browsers we'll demo on, and how should D6KELE-20 (voice module) and D6KELE-31 (voice UI) use it?

**Scope (2026-11-15):** the team will support **Chrome only** (Windows and macOS desktop). Edge, Firefox, Safari and phones are out of scope, so they were not tested. Mac Chrome gave the same results as Windows Chrome (reported by Daniel; no separate raw block).

**Answer:** Yes, on Chrome. English recognition was exact in 10/10 runs. Korean recognition works but is less accurate: 1 of 5 sentences was exact, 2 were close, 1 was wrong and 1 lost its first words (section 1). A transcript is ready about **1.55 s** after the learner's last word with our 1.5 s silence timer (section 2). Mixed Korean/English sentences are the weak spot: recognition handles one language per session, so the other language's words come out transliterated or wrong (section 3). Spoken replies start 77–358 ms after `speak()` with Chrome's local Microsoft voices and long replies (~55 s) played to the end, so the whole loop fits the ≈ 5 s budget (about 4.9 s). The Google network voices that `pickVoice` prefers were not timed (proposal 4). The workarounds already in `src/lib/voice/` (PR #39) are needed and correct on Chrome: Q1, Q2 and Q4 were all seen (section 4).

Decisions this doc asks for are in section 8 (`TODO(team)`). Until the team agrees, everything here is a recommendation.

---

## 1. Support matrix

Pass = works for the tutor flow (recognition returns the sentence / a natural voice speaks it). Versions are the ones tested. Accuracy is from Appendix B, run 2 (Chrome 157). The Korean and mixed sentences were partly played from a phone (Google Translate/Papago-style TTS), which sometimes wasn't picked up, and partly read aloud by a non-native speaker, which worked every time; the run doesn't record which rows were which.

| Device · OS | Browser (version) | STT ko-KR | STT en-US | TTS ko-KR (voice) | TTS en-US (voice) | Tested by |
|---|---|---|---|---|---|---|
| Windows PC · Windows 10/11 (x64) | Chrome 157 | Pass, lower accuracy (below) | Pass (10/10 exact) | Pass: Microsoft Heami (local). Google 한국의 (network) present, not timed | Pass: Microsoft David (local). Google US English (network) present, not timed | Daniel |
| Mac · macOS 27.2.1 | Chrome (version not recorded) | same as Windows (reported) | same as Windows (reported) | not run | not run | Daniel |

**Korean accuracy (ko-KR, Chrome 157):**

| ID | Expected | Got | Verdict |
|---|---|---|---|
| K1 | 안녕하세요, 만나서 반가워요. | 안녕하세요 만나서 반가워요 | exact (no punctuation) |
| K2 | 오늘 날씨가 정말 좋네요. | 오늘 날씨가 정말 좋았어요 | close: ending changed (좋네요 → 좋았어요) |
| K3 | 지하철역이 어디에 있어요? | 당연히 있나요 | wrong |
| K4 | 커피 두 잔하고 케이크 한 조각 주세요. | 두 잔하고 케이크 한 조각 커피 주세요 | close: right words, 커피 moved |
| K5 | 다음 주 토요일에 친구랑 부산에 가요. | 친구랑 부산에 가요 (twice) | first three words dropped |

Confidence was 0.72–0.87 for Korean against 0.92–0.97 for English. The tutor will see imperfect Korean transcripts, so learners should be able to check the text before it is sent (proposal 3).

## 2. Latency

Measured on the spike page (browser clock), Chrome 157 on Windows, Appendix B run 2. Median / max.

| Device · browser | last word → transcript ready (`end`), silence timer 1.5 s | silence → `end` without our timer | start → first interim | TTS ko speak→start | TTS en speak→start |
|---|---|---|---|---|---|
| Windows · Chrome 157 | ko 1541 / 1553 ms (9 runs); en 1539 / 1553 ms (7 runs) | 14.4 – 29.6 s (5 runs, en) | en ≈ 0.9 – 1.4 s | Microsoft Heami: 358 ms short, 77 ms long | Microsoft David: 277 ms short, 265 ms long |

How to read it:

- With `continuous = true`, Chrome sends the final result while it is still listening and fires `speechend` only after our `stop()`. So `speechend → final` came out at about −1.5 s in every run and isn't a useful measure. "Last result → `end`" is: our timer waits 1.5 s after the last result, then Chrome needs 31–53 ms to send `end`.
- Without our timer, Chrome kept listening for 14–30 s after the learner stopped (Q2), so the timer is required.
- "Start → first interim" includes however long the tester took to start speaking. The Korean runs had outliers of 8–26 s for that reason, so only the English figures are shown.

TTS was timed with the local Microsoft voices only (Appendix B run 2, TTS table). The long texts played for 53.7 s (ko) and 54.8 s (en) and ended normally, so Q6 (cut-off after ~15 s) did not happen with local voices.

**Budget (AC6, ≈ 5 s from end of speech to spoken reply):** 1.55 s STT (measured) + ≤ 3 s tutor reply (D6KELE-12 target) + ≤ 0.36 s TTS start (measured, local voices) = **≈ 4.9 s**. That fits, but with almost no margin: if the tutor reply is near its 3 s limit, a slower voice start pushes it over. The Google network voices that `pickVoice` currently prefers were not timed (proposal 4).

## 3. Mixed Korean/English (AC2)

Recognition handles one language per session, so each mixed sentence ran in the language that carries the sentence: `ko-KR` for M1/M3/M5, `en-US` for M2/M4. Chrome 157, Appendix B run 2.

| Sentence | Session | Expected | Chrome | Verdict |
|---|---|---|---|---|
| M1 | ko-KR | 저는 Netflix에서 드라마를 봐요. | 저는 넷플릭스에서 봐요 | English brand transliterated (넷플릭스), fine for the tutor; 드라마를 dropped |
| M2 | en-US | I really like 김치찌개 and 불고기. | I really like kimchi chicken and Buddha groogy | Korean words wrong |
| M3 | ko-KR | 오늘 meeting이 몇 시에 있어요? | 오늘 후회가 몇 시 있어요 | English word wrong (meeting → 후회) |
| M4 | en-US | Can you say 감사합니다 one more time? | can you say come send me that one more time | Korean word wrong |
| M5 | ko-KR | 제 favorite food는 pizza예요. | 제일 좋아하는 음식은 피자제여요 | pizza transliterated (피자); "favorite food" came back as Korean words, which suggests the audio played was not the written sentence: re-check |

Common English loanwords (Netflix, pizza) come back in Hangul and are usable. Words that aren't loanwords, in either direction, are lost. The session language must be the learner's **target language**, as implemented.

## 4. Quirks and workarounds (for D6KELE-20)

Rows marked **seen** were observed on the spike page; **documented** come from vendor docs or known browser bugs. Rows that only affect other browsers are kept for reference but are out of scope now that we support Chrome only. All workarounds are already in `src/lib/voice/` (task 033, PR #39); a device run either confirms them or changes the constants.

| # | Browser(s) | Quirk | Status | Workaround in `src/lib/voice/` |
|---|---|---|---|---|
| Q1 | Chrome (Windows) | With `continuous = false`, recognition ends at the first pause: K1 "안녕하세요, 만나서 반가워요." came back as "안녕하세요" (Appendix B run 1, rows 3–4). With `continuous = true` the whole sentence came back (run 2, row 11) | **seen** | `continuous = true` + our own end-of-speech timer: `stop()` 1.5 s after the last result, then `onSilence` (`RECOGNITION_SETTINGS.silenceMs`) |
| Q2 | Chrome (and Safari, documented) | A continuous session doesn't end soon after speech stops: Chrome kept listening 14–30 s after the last word (run 2, rows 2/4/6/8/10) | **seen** | `noSpeechMs = 8000`: stop with `no-speech` if nothing was heard |
| Q3 | Chrome, Edge, Safari | Only `webkitSpeechRecognition` exists in some versions | documented (Chrome 156/157 expose both) | `window.SpeechRecognition ?? window.webkitSpeechRecognition`; `isSttSupported()` false when neither (Firefox) |
| Q4 | Chrome | `stop()` doesn't always turn the last interim text into a final result: 11 interims, then `end` with no final (run 2, row 21) | **seen** | `stopListening` keeps the last interim text; gives up waiting after `stopTimeoutMs = 3000` |
| Q5 | Chrome | `getVoices()` is empty until `voiceschanged` | documented (Chrome had voices after 60–78 ms) | wait up to 2 s for `voiceschanged`; retry later if still empty |
| Q6 | Chrome (network voices) | One long utterance stops after about 15 s | documented; **not seen** with local Microsoft voices (≈ 55 s played to the end) | replies are split into sentences (`splitSentences`, 20–200 characters) and spoken one at a time |
| Q7 | Network voices (Google, Edge Online) | `end` sometimes never fires | documented | a per-sentence safety timeout (5 s + 200 ms per character) |
| Q8 | Safari iOS (out of scope) | `speak()` works only from a user gesture until speech has played once | documented | `primeSpeech()` speaks an empty utterance inside the mic tap |
| Q9 | All | `aborted` fires when our own code stops or restarts recognition | documented | ignored when the module caused it |
| Q10 | All | Recognition and synthesis together pick up the tutor's own voice | documented | `startListening` cancels any speech first |
| Q11 | Chrome | A final result can be empty (confidence 0) right after start (run 2, row 18) | **seen** | treated as an empty transcript: "Didn't catch that" |
| Q12 | Chrome | Occasional `network` error mid-session; the next try worked (run 2, rows 10, 19 → 20) | **seen** | first `network` → retry message; two in a row → blocked (`NETWORK_FAILURES_TO_BLOCK = 2`) |

## 5. Recommended settings

As implemented in `voiceUtils.ts` (PR #39); change the constants if the device runs disagree.

- **Recognition:** `continuous = true`, `interimResults = true`, `maxAlternatives = 1`; the constructor is `SpeechRecognition ?? webkitSpeechRecognition`; the module calls `stop()` itself 1.5 s after the last result (Q1), gives up after 8 s with nothing heard (Q2), and waits at most 3 s for the final result after `stop()` (Q4). One language per session: the session's target language (`ko-KR` or `en-US`).
- **Voice selection rule (`pickVoice`, `isTtsSupported(lang)`):** voices with exactly that `lang`, else the same prefix (`ko`, `en`); among them, names matching `natural|online|neural|google|premium|enhanced` first, then local voices, then the browser default. No match → `isTtsSupported(lang) = false` and the speaker toggle is disabled with an explanation. On Chrome (Windows) this picks Google 한국의 (ko-KR) and Google US English (en-US); whether those sound most natural (AC4) is still to judge by ear.

## 6. Error codes → user messages (for D6KELE-31)

Draft copy; the Korean goes to Dr. Kim with D6KELE-64.

Mapping from `mapRecognitionError` (PR #39); copy from `voiceMessages.ts` (PR #46). "Seen" fills in as the runs report errors.

| `SpeechRecognitionErrorEvent.error` / condition | `VoiceError` (D6KELE-20) | When we saw it | Message (EN) | Message (KO draft) |
|---|---|---|---|---|
| `not-allowed`, `service-not-allowed` | `permission-denied` | | Microphone access is blocked. Allow it in your browser's site settings, then reload the page. | 마이크 사용이 차단되어 있어요. 브라우저의 사이트 설정에서 허용한 후 페이지를 새로고침하세요. |
| `audio-capture` | `audio-capture` | | No microphone was found. Check that one is connected. | 마이크를 찾을 수 없어요. 마이크가 연결되어 있는지 확인하세요. |
| `no-speech`, or nothing heard for 8 s | `no-speech` | | Didn't catch that, try again. | 잘 듣지 못했어요. 다시 말해 주세요. |
| Empty transcript after stopping | (none) | Chrome 156 run 1 row 1; Chrome 157 rows 15, 18, 21 (21 is rescued by Q4 when interims exist) | Didn't catch that, try again. | 잘 듣지 못했어요. 다시 말해 주세요. |
| `network` (first time) | `network` | Chrome 157 rows 10 and 19; each was a single failure and the retry worked | Speech recognition had a connection problem. Try again. | 음성 인식 연결에 문제가 있었어요. 다시 시도해 주세요. |
| `network` (again), or an unknown code | `network` | not seen | Voice input isn't available in this browser right now. You can still type. | 지금 이 브라우저에서는 음성 입력을 사용할 수 없어요. 입력은 계속 할 수 있어요. |
| `language-not-supported`, or no `SpeechRecognition` (Firefox) | `unsupported` | | Voice input isn't supported in this browser. Try Chrome, Edge or Safari. You can still type. (Needs updating for Chrome only: proposal 2.) | 이 브라우저에서는 음성 입력을 지원하지 않아요. Chrome, Edge 또는 Safari를 사용해 보세요. 입력은 계속 할 수 있어요. |
| `aborted` | `aborted` | | none when our own code stopped it (Q9); otherwise: Couldn't start listening. Try again. | 듣기를 시작하지 못했어요. 다시 시도해 주세요. |
| No voice for the language | (`isTtsSupported` false) | | Spoken replies aren't available for this language in this browser. | 이 브라우저에서는 이 언어로 답변을 들을 수 없어요. |

## 7. Mic notice check (security.md)

| Browser | Where recognition runs (documented / observed) | Notice still accurate? |
|---|---|---|
| Chrome 157 (Windows, macOS) | Google's servers (documented). Observed: `network` errors during recognition (Appendix B run 2, rows 10, 19) show it depends on a network service. The spike page makes no network calls of its own, so no audio went to LangMatch. | **Yes.** The notice already names Chrome as a browser that converts speech on the browser company's servers. |

## 8. Proposals for the team (`TODO(team)`)

1. **`continuous = true` with our own 1.5 s silence timer** instead of the ticket's `continuous = false` (Q1, Q2). Already implemented in PR #39. On Chrome the transcript is ready 1.55 s after the last word, which leaves ≈ 0.45 s for TTS to start inside the 5 s budget (section 2). Recommendation: keep 1.5 s. The TTS run with local voices fits the budget (≈ 4.9 s); revisit only if the Google network voices start too slowly (proposal 4). 1.0 s risks cutting slow speakers.
2. **Chrome-only copy and behavior.** With Chrome as the only supported browser: (a) the `unsupported` message (`voiceMessages.ts`, PR #46) should say "Try Chrome" instead of "Try Chrome, Edge or Safari" (UX copy, so the Korean goes to Dr. Kim with D6KELE-64); (b) decide whether Edge and Safari, which do have `SpeechRecognition`, keep voice enabled as untested (recommended: yes, no code change) or are blocked by browser detection.
3. **Let the learner check the transcript before it is sent.** Korean recognition got 1 of 5 sentences exact (section 1) and mixed sentences lose words (section 3). PR #46 sends the transcript automatically when the learner stops. Options: (a) keep auto-send (fastest, fits the 5 s budget); (b) put the transcript in the input box for the learner to edit and send (recommended for Korean); (c) auto-send for English, review for Korean.
4. **Local or network voices.** `pickVoice` prefers names matching `google|natural|online…`, so on Chrome it picks the Google network voices, which were not timed and are the ones Q6/Q7 warn about. The local Microsoft voices started in 77–358 ms and played 55 s without cutting off. Options: (a) keep preferring network voices, and time them before the demo; (b) prefer local voices when they exist (faster, no network, possibly less natural; a one-line change to `pickVoice` in PR #39). Recommended: time the Google voices once on the spike page, then decide by ear (AC4).

---

## Appendix A. Test sentences

Read once at a normal pace, then stay quiet (the page measures when the browser stops on its own).

| ID | Sentence | Notes |
|---|---|---|
| K1 | 안녕하세요, 만나서 반가워요. | greeting |
| K2 | 오늘 날씨가 정말 좋네요. | also the short TTS sentence (ko) |
| K3 | 지하철역이 어디에 있어요? | question |
| K4 | 커피 두 잔하고 케이크 한 조각 주세요. | native-Korean numbers + counters |
| K5 | 다음 주 토요일에 친구랑 부산에 가요. | date + proper noun |
| E1 | Nice to meet you, my name is Alex. | greeting + name |
| E2 | Could you tell me where the train station is? | question; also the short TTS sentence (en) |
| E3 | I usually study Korean for thirty minutes every day. | number |
| E4 | Last weekend I watched a movie with my friends. | past tense |
| E5 | What time does the coffee shop open tomorrow? | question |
| M1 | 저는 Netflix에서 드라마를 봐요. | English brand in Korean |
| M2 | I really like 김치찌개 and 불고기. | Korean food words in English |
| M3 | 오늘 meeting이 몇 시에 있어요? | Konglish-style mix |
| M4 | Can you say 감사합니다 one more time? | Korean phrase in English |
| M5 | 제 favorite food는 pizza예요. | two English words in Korean |

The long TTS texts (~40 s in each language) are on the spike page and are not reproduced here.

## Appendix B. Raw results

Pasted from the spike page's "Copy results" button, one block per device and browser. Run 1 used `continuous = false`; run 2 is the main Chrome run.

### Windows PC — Chrome 156 (partial run 1, 2026-11-08) — tester DL

Device/version fields were left blank on the page; filled from the user agent. 4 STT runs, no TTS runs yet.

```
userAgent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36
secureContext: true · SpeechRecognition: true · webkitSpeechRecognition: true · speechSynthesis: true
location: http://localhost:5500 · micPermission: granted
voices: 23 total, ko: 2, en: 6 (first available after 60 ms)
ko-KR: Microsoft Heami - Korean (Korean) [ko-KR, local]; Google 한국의 [ko-KR, network]
en-US: Microsoft David [local, default]; Microsoft Mark [local]; Microsoft Zira [local]; Google US English [network]; Google UK English Female/Male [en-GB, network]
```

| # | sentence | lang | interim | continuous | transcript | conf | first interim (ms) | speechend→final (ms) | speechend→end (ms) | interims | stopped by | errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | K1 | ko-KR | true | false | (empty) | | | | 49 | 0 | stop() | |
| 2 | E1 | en-US | true | false | nice to meet you my name is Alex | 0.99 | 1835 | 60 | 66 | 13 | browser | |
| 3 | K1 | ko-KR | true | false | 안녕하세요 | 0.87 | 1718 | 29 | 54 | 2 | browser | |
| 4 | K1 | ko-KR | true | false | 안녕하세요 | 0.87 | 1699 | 11 | 12 | 2 | browser | |

**First observation:** with `continuous = false`, Chrome ended recognition at the pause after the comma in K1 (runs 3–4: only "안녕하세요" of "안녕하세요, 만나서 반가워요."). Re-run K1 with `continuous = true` to compare.

### Windows PC — Chrome 157 (run 2, 2026-11-15) — tester DL

Device/tester fields were left blank on the page; filled from the user agent. 25 STT runs and 4 TTS runs. Mac Chrome (macOS 27.2.1) was reported to give the same results (no block pasted). The Korean and mixed sentences were partly played from a phone and partly read aloud by the tester; which rows were which wasn't recorded.

```
userAgent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36
secureContext: true · SpeechRecognition: true · webkitSpeechRecognition: true · speechSynthesis: true
location: http://localhost:5500 · micPermission: granted
voices: 23 total, ko: 2, en: 6 (first available after 78 ms)
ko voices: Microsoft Heami - Korean (Korean) [ko-KR, local]; Google 한국의 [ko-KR, network]
en voices: Microsoft David - English (United States) [en-US, local, default]; Microsoft Mark - English (United States) [en-US, local]; Microsoft Zira - English (United States) [en-US, local]; Google US English [en-US, network]; Google UK English Female [en-GB, network]; Google UK English Male [en-GB, network]
```

| # | sentence | lang | continuous | silence ms | transcript | conf | first interim (ms) | speechend→final (ms) | last result→end (ms) | interims | stopped by | errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | E1 | en-US | true | 1500 | nice to meet you my name is Alex | 0.97 | 1331 | -1515 | 1553 | 21 | silence 1500 ms |  |
| 2 | E1 | en-US | true | 0 | nice to meet you my name is Alex | 0.97 | 1035 | -14356 | 14394 | 20 | browser |  |
| 3 | E2 | en-US | true | 1500 | could you tell me where the train station is | 0.97 | 1074 | -1514 | 1544 | 24 | silence 1500 ms |  |
| 4 | E2 | en-US | true | 0 | could you tell me where the train station is | 0.97 | 909 | -22874 | 22909 | 25 | browser |  |
| 5 | E3 | en-US | true | 1500 | I usually study Korean for 30 minutes every day | 0.94 | 1180 | -1502 | 1534 | 34 | silence 1500 ms |  |
| 6 | E3 | en-US | true | 0 | I usually study Korean for 30 minutes every day | 0.92 | 1191 | -14470 | 14565 | 32 | browser |  |
| 7 | E4 | en-US | true | 1500 | last weekend I watched a movie with my friends | 0.96 | 1177 | -1507 | 1532 | 34 | silence 1500 ms |  |
| 8 | E4 | en-US | true | 0 | last weekend I watched a movie with my friends | 0.95 | 1297 | -14382 | 14411 | 30 | browser |  |
| 9 | E5 | en-US | true | 1500 | what time does the coffee shop open tomorrow | 0.97 | 1087 | -1503 | 1539 | 26 | silence 1500 ms |  |
| 10 | E5 | en-US | true | 0 | what time does the coffee shop open tomorrow | 0.97 | 1399 | -29564 | 29572 | 25 | browser | network |
| 11 | K1 | ko-KR | true | 1500 | 안녕하세요 만나서 반가워요 | 0.87 | 1180 | -1505 | 1541 | 14 | silence 1500 ms |  |
| 12 | K2 | ko-KR | true | 1500 | 오늘 날씨가 정말 좋았어요 | 0.77 | 1575 | -1518 | 1551 | 12 | silence 1500 ms |  |
| 13 | K3 | ko-KR | true | 1500 | 당연히 있나요 | 0.78 | 26379 | -1514 | 1547 | 7 | silence 1500 ms |  |
| 14 | K4 | ko-KR | true | 1500 | 두 잔하고 케이크 한 조각 커피 주세요 | 0.87 | 13350 | -1510 | 1537 | 29 | silence 1500 ms |  |
| 15 | K5 | ko-KR | true | 1500 | (empty) |  |  |  |  | 0 | stop() |  |
| 16 | K5 | ko-KR | true | 1500 | 친구랑 부산에 가요 | 0.84 | 3285 | -1504 | 1534 | 12 | silence 1500 ms |  |
| 17 | K5 | ko-KR | true | 1500 | 친구랑 부산에 가요 | 0.72 | 3172 | -1518 | 1553 | 12 | silence 1500 ms |  |
| 18 | M1 | ko-KR | true | 1500 | (empty) | 0.00 |  | 14 | 1 | 0 | silence 1500 ms |  |
| 19 | M1 | ko-KR | true | 1500 | (empty) |  | 1714 |  | 1263 | 15 | browser | network |
| 20 | M1 | ko-KR | true | 1500 | 저는 넷플릭스에서 봐요 | 0.87 | 1685 | -1511 | 1533 | 25 | silence 1500 ms |  |
| 21 | M2 | en-US | true | 1500 | (empty) |  | 2846 |  | 1543 | 11 | silence 1500 ms |  |
| 22 | M2 | en-US | true | 1500 | I really like kimchi chicken and Buddha groogy | 0.93 | 1017 | -1524 | 1548 | 31 | silence 1500 ms |  |
| 23 | M3 | ko-KR | true | 1500 | 오늘 후회가 몇 시 있어요 | 0.87 | 8570 | -1516 | 1531 | 19 | silence 1500 ms |  |
| 24 | M4 | en-US | true | 1500 | can you say come send me that one more time | 0.95 | 1106 | -1511 | 1538 | 26 | silence 1500 ms |  |
| 25 | M5 | ko-KR | true | 1500 | 제일 좋아하는 음식은 피자제여요 | 0.86 | 1473 | -1519 | 1543 | 29 | silence 1500 ms |  |

| # | lang | voice | text | speak→start (ms) | duration (ms) | ended by | errors |
|---|---|---|---|---|---|---|---|
| 1 | ko-KR | Microsoft Heami - Korean (Korean) | short | 358 | 2960 | end |  |
| 2 | en-US | Microsoft David - English (United States) | short | 277 | 3457 | end |  |
| 3 | ko-KR | Microsoft Heami - Korean (Korean) | long | 77 | 53666 | end |  |
| 4 | en-US | Microsoft David - English (United States) | long | 265 | 54838 | end |  |
