# Voice: browser support for speech-to-text and text-to-speech (D6KELE-9)

**Status:** in progress — device runs under way · **Author:** Daniel Lim (with Claude Code) · **Date:** 2026-11-08 · **Epic:** D6KELE-1 · **Task:** [032](../tasks/032-voice-browser-support.md)

**Question:** Does the browser Web Speech API (`SpeechRecognition` + `speechSynthesis`, DDD Table 3 / [voice.md](../features/voice.md)) work on the browsers and phones we'll demo on, and how should D6KELE-20 (voice module) and D6KELE-31 (voice UI) use it?

**Answer:** _to be written once every device is in (sections 1–3)._

Decisions this doc asks for are in section 8 (`TODO(team)`). Until the team agrees, everything here is a recommendation.

---

## 1. Support matrix

Pass = works for the tutor flow (recognition returns the sentence / a natural voice speaks it). Versions are the ones tested.

| Device · OS | Browser (version) | STT ko-KR | STT en-US | TTS ko-KR (voice) | TTS en-US (voice) | Tested by |
|---|---|---|---|---|---|---|
| Windows PC · Windows _?_ | Chrome _?_ | | | | | Daniel |
| Windows PC · Windows _?_ | Edge _?_ | | | | | Daniel |
| Windows PC · Windows _?_ | Firefox _?_ (expected: no STT) | | | | | Daniel |
| Mac · macOS _?_ | Safari _?_ | | | | | Daniel |
| Mac · macOS _?_ | Chrome _?_ | | | | | Daniel |
| iPhone · iOS _?_ | Safari _?_ | | | | | _teammate_ |
| Android · _?_ | Chrome _?_ | | | | | _teammate_ |

## 2. Latency

Measured on the spike page (browser clock). STT: `speechend` → final result. TTS: `speak()` → `start`. Median / max over the runs listed in the appendix.

| Device · browser | STT ko speechend→final | STT en speechend→final | silence → `end` | TTS ko speak→start | TTS en speak→start |
|---|---|---|---|---|---|

**Budget (AC6, ≈ 5 s from end of speech to spoken reply):** _to be filled — STT finalization (measured) + tutor reply (≤ 3 s, D6KELE-12) + TTS start (measured)._

## 3. Mixed Korean/English (AC2)

Recognition handles one language per session, so each mixed sentence is run with `ko-KR` (and, for M2/M4, `en-US`).

| Sentence | Expected | Chrome | Edge | Safari macOS | Safari iOS | Chrome Android |
|---|---|---|---|---|---|---|

## 4. Quirks and workarounds (for D6KELE-20)

| # | Browser(s) | Quirk | Workaround in `src/lib/voice/` |
|---|---|---|---|

## 5. Recommended settings

- **Recognition:** _to be filled (`interimResults`, `continuous`, `maxAlternatives`, prefix handling, when to call `stop()`)._
- **Voice selection rule (`isTtsSupported(lang)`):** _to be filled._

## 6. Error codes → user messages (for D6KELE-31)

Draft copy; the Korean goes to Dr. Kim with D6KELE-64.

| `SpeechRecognitionErrorEvent.error` / condition | `VoiceError` (D6KELE-20) | When we saw it | Message (EN) | Message (KO draft) |
|---|---|---|---|---|

## 7. Mic notice check (security.md)

| Browser | Where recognition runs (documented / observed) | Notice still accurate? |
|---|---|---|

## 8. Proposals for the team (`TODO(team)`)

_None yet._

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

Pasted from the spike page's "Copy results" button, one block per device and browser.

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
