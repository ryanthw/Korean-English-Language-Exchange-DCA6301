# Plan: Task 068, conversation starter bank shared by Chat and video calls (D6KELE-107)

**Status:** approved by the ticket owner (2026-11-29) and implemented; see "Results". The Korean copy is waiting for Dr. Kim's review (AC3).

## What changes

| File | Change |
|---|---|
| `GG/Frontend/src/app/constants/conversationStarters.json` | **New.** The bank: 90 starters in 10 categories, with the writing rules and how it was made in its header (`_about`, `_rules`) |
| `GG/Frontend/src/app/constants/conversationPrompts.ts` | Now a typed wrapper around the JSON. Same interfaces and the same `CONVERSATION_PROMPT_CATEGORIES` export, so `ConversationPrompts.tsx` and `Chat.tsx` are unchanged |
| `GG/Frontend/src/lib/conversationStarters.ts` (+ `.test.ts`) | **New.** Pure helpers `starterText`, `nextStarter`, `promptsFor` for the video call (task 069), with Vitest tests |
| `GG/Frontend/scripts/check-starters.mjs`, `package.json` | **New** `npm run check:starters` (same pattern as `check:contrast`) |
| `.github/workflows/ci.yml` | Runs `npm run check:starters` in the frontend job (blocking) |

No backend, schema or API changes. No new libraries. Nothing is generated at runtime (team decision 2026-11-19).

## Writing rules

Also in the JSON header (`_rules`):

1. Open-ended, not a yes/no question. "Would you rather …" choices are fine.
2. Suitable for two people who just met.
3. At most 120 characters per language.
4. Natural, polite Korean (해요체). Avoid 당신.
5. No politics, religion, dating/romance or money, and never ask for personal data (address, school name, phone number, …).

**How it was made:** drafted once, offline, during development, with an AI assistant (Claude Code). Every line still needs a team member's review in the PR, and the Korean goes to Dr. Kim before release.

## Decisions (ticket owner, 2026-11-29)

- **R1:** the v5 prompts that broke the rules (yes/no questions, `prac-4`, which was an invitation, and `cul-2`'s 당신) keep their ids, but their text is rewritten. Ids aren't stored anywhere (Chat sends only the text), so this is safe. Seven v5 prompts are unchanged.
- **R2:** 10 categories. `culture` and `practice` keep their ids, relabelled "Culture & holidays" and "Language learning".
- **R3:** the helper is at `src/lib/conversationStarters.ts`, next to the other pure helpers (`src/lib/voice`, `scheduleCellState.ts`). The ticket said `src/app/lib/`, which doesn't exist.
- **R4:** `nextStarter`'s "current" starter is the id added to `seen` **last** (Sets keep insertion order), so the ticket's signature is unchanged. When every prompt has been seen, it picks any prompt but the current one, and the caller resets `seen` to the returned id. A pool of one returns that prompt; an empty pool throws.
- **R5:** the yes/no check is a **warning** (English that starts with Do/Have/Can/Is/…, except "Would you rather"). The six rules from the ticket are errors.
- **R6:** `check:starters` runs in CI.
- **R7:** the Korean review table below is sent to Dr. Kim by a team member, and the PR tracks it.
- **R8:** the drafting was AI-assisted, as allowed by the ticket.

The ticket says the v5 catalog had 21 prompts. It had **20** (5 categories × 4), and all 20 ids are kept.

## `check:starters`

Errors (exit 1): duplicate ids (prompts and categories), an empty language, more than 120 characters (counted in code points), a category id not in the script's known list, a missing emoji, and the same text twice in one language (ignoring case, spaces and punctuation). Warnings (exit 0): English that starts like a yes/no question. It prints a Markdown summary table. `node scripts/check-starters.mjs <file>` checks another file.

## Tests

- `src/lib/conversationStarters.test.ts` (Vitest, 13 tests):
  - `starterText` for both languages;
  - `nextStarter`: picks only unseen prompts, uses `rand`, starts over without repeating the current one, a pool of one, seen ids outside the pool, `rand` returning 1 or a negative number, every prompt shown once before a repeat, an empty pool throws;
  - `promptsFor`: `'all'`, one category, an unknown id;
  - the bank: ≥ 80 starters in ≥ 8 categories, and all 20 v5 ids are kept.
- `check:starters` on a deliberately broken copy: every error type is reported, and the exit code is 1.
- Chat prompt panel in the browser, English and Korean, 360 px.

## Results (2026-11-29)

| Check | Result |
|---|---|
| `npm run check:starters` | ✅ 90 starters in 10 categories, 0 errors, 0 warnings |
| `check:starters` on a broken copy (duplicate id, empty Korean, 121 chars, unknown category, missing emoji, duplicate text, a yes/no line, a "Would you rather" line) | ✅ 6 errors + 1 warning, exit 1. "Would you rather" isn't flagged. 120 Korean characters passes |
| `npm run lint` | ✅ passes |
| `npm test` | ✅ 94/94 (13 new) |
| `npm run build` | ✅ passes |
| `npm run typecheck` | 63 errors **before and after** this change (all pre-existing v5 `src/api/*` typing; `development.md` says 66, which is out of date). None in the new or changed files. `npm run verify` exits non-zero because of these, as it did before |
| Chat prompt panel (`ConversationPrompts.tsx`, both the panel and the empty-state variant), English and Korean | ✅ Checked in Chrome in a same-origin 360 px iframe, in a temporary harness page (not committed) with the real component and `LanguageProvider`. All 10 category tabs show, with 9 prompts each. **Send** passes the English text as before. Korean labels and buttons switch. No horizontal page scroll and no clipped text at 360 px in either language; the category row scrolls inside its strip, as in v5 |

Not checked: the full Chat page with a real partner (no local backend `.env` on this machine). The component and its props are unchanged, and only its data source changed.

Unrelated, not changed (out of scope): Chat always sends `prompt.english`, even when the UI is in Korean.

## Korean copy review (AC3)

Sent to Dr. Kim by: — · Date: — · Response: —

The category labels: 대화 시작 · 취미 · 음식 · 문화와 명절 · 언어 공부 · 여행 · 일상 · 영화·음악·K-콘텐츠 · 학교와 일 · 둘 중에 고르기.

| Id | English | Korean | Status |
|---|---|---|---|
| **Icebreakers / 대화 시작** | | | |
| ice-1 | Hi! Nice to meet you. How's your day going? | 안녕하세요! 만나서 반가워요. 오늘 하루 어때요? | v5 (unchanged) |
| ice-2 | What made you want to learn this language? | 이 언어를 배우고 싶은 이유가 뭐예요? | v5 (unchanged) |
| ice-3 | How long have you been studying, and how did you start? | 공부한 지 얼마나 됐어요? 어떻게 시작하게 됐어요? | v5 (rewritten) |
| ice-4 | What's something you love about the place where you grew up? | 자란 곳에서 가장 좋아하는 점이 뭐예요? | v5 (rewritten) |
| ice-5 | What's something that made you smile this week? | 이번 주에 웃게 만든 일이 있다면 뭐예요? | new |
| ice-6 | How would your friends describe you in three words? | 친구들이 세 단어로 표현한다면 어떤 사람이라고 할 것 같아요? | new |
| ice-7 | What are you looking forward to this month? | 이번 달에 가장 기대되는 일이 뭐예요? | new |
| ice-8 | What's a small thing that always makes your day better? | 하루를 항상 기분 좋게 만들어 주는 작은 일이 뭐예요? | new |
| ice-9 | What are you most curious about in my country? | 저희 나라에 대해 가장 궁금한 게 뭐예요? | new |
| **Hobbies / 취미** | | | |
| hob-1 | What do you like to do in your free time? | 여가 시간에 뭐 하는 걸 좋아해요? | v5 (unchanged) |
| hob-2 | Which K-pop groups or singers do you like, and why? | 어떤 케이팝 그룹이나 가수를 좋아해요? 이유도 궁금해요. | v5 (rewritten) |
| hob-3 | What kind of movies do you enjoy? | 어떤 영화를 좋아해요? | v5 (unchanged) |
| hob-4 | What's a game you've enjoyed playing recently? | 최근에 재미있게 한 게임이 뭐예요? | v5 (rewritten) |
| hob-5 | What hobby would you like to try someday? | 언젠가 해 보고 싶은 취미가 뭐예요? | new |
| hob-6 | How did you get into your favorite hobby? | 가장 좋아하는 취미는 어떻게 시작하게 됐어요? | new |
| hob-7 | What's the best way to spend a rainy day? | 비 오는 날을 보내는 가장 좋은 방법이 뭐라고 생각해요? | new |
| hob-8 | What kind of books or webtoons do you like to read? | 어떤 책이나 웹툰을 즐겨 읽어요? | new |
| hob-9 | What sports or exercise do you enjoy? | 어떤 운동을 즐겨 해요? | new |
| **Food / 음식** | | | |
| food-1 | What's your favorite Korean dish? | 가장 좋아하는 한국 음식이 뭐예요? | v5 (unchanged) |
| food-2 | How well do you handle spicy food? | 매운 음식은 얼마나 잘 먹어요? | v5 (rewritten) |
| food-3 | What's a dish you'd like to learn to cook? | 만드는 법을 배우고 싶은 요리가 뭐예요? | v5 (rewritten) |
| food-4 | What did you have for lunch today? | 오늘 점심으로 뭐 먹었어요? | v5 (unchanged) |
| food-5 | If you could recommend one dish for me to try, what would it be? | 꼭 먹어 봐야 할 음식을 하나 추천한다면 뭐예요? | new |
| food-6 | What's your go-to comfort food? | 기분이 안 좋을 때 생각나는 음식이 뭐예요? | new |
| food-7 | What's the most unusual food you've ever tried? | 지금까지 먹어 본 음식 중에 가장 특이한 게 뭐예요? | new |
| food-8 | What does a typical breakfast look like for you? | 아침은 보통 어떻게 먹어요? | new |
| food-9 | Which convenience store snack or drink would you recommend? | 편의점에서 추천하고 싶은 간식이나 음료가 뭐예요? | new |
| **Culture & holidays / 문화와 명절** | | | |
| cul-1 | What place would you most like to visit in my country? | 저희 나라에서 가장 가 보고 싶은 곳이 어디예요? | v5 (rewritten) |
| cul-2 | What's a tradition from your culture that you love? | 가장 좋아하는 전통이나 풍습이 뭐예요? | v5 (rewritten) |
| cul-3 | What's a holiday you celebrate, and how do you spend it? | 어떤 명절을 지내요? 보통 어떻게 보내요? | v5 (rewritten) |
| cul-4 | What's a phrase you wish you had learned earlier? | 더 일찍 알았으면 좋았을 표현이 뭐예요? | v5 (rewritten) |
| cul-5 | What's something about my culture that surprised you? | 저희 문화에서 놀라웠던 점이 있다면 뭐예요? | new |
| cul-6 | How do people where you live usually celebrate birthdays? | 사는 곳에서는 보통 생일을 어떻게 축하해요? | new |
| cul-7 | What custom where you live might surprise a visitor? | 사는 곳에서 외국인이 놀랄 만한 문화가 뭐예요? | new |
| cul-8 | What's your favorite season, and what do people do then? | 가장 좋아하는 계절은 언제예요? 그때 사람들은 보통 뭘 해요? | new |
| cul-9 | What's a traditional game or activity you enjoyed as a child? | 어렸을 때 즐겼던 전통 놀이가 뭐예요? | new |
| **Language learning / 언어 공부** | | | |
| prac-1 | How would you introduce yourself in the language you're learning? | 배우고 있는 언어로 자기소개를 한다면 어떻게 할 거예요? | v5 (rewritten) |
| prac-2 | How would you like me to correct your mistakes? | 실수를 어떻게 고쳐 주면 좋겠어요? | v5 (rewritten) |
| prac-3 | How do you say this naturally? | 이걸 자연스럽게 어떻게 말해요? | v5 (unchanged) |
| prac-4 | What's the hardest part of learning this language for you? | 이 언어를 배울 때 가장 어려운 점이 뭐예요? | v5 (rewritten) |
| prac-5 | What's your favorite word in the language you're learning? | 배우고 있는 언어에서 가장 좋아하는 단어가 뭐예요? | new |
| prac-6 | How do you practice when you don't have a partner? | 연습 상대가 없을 때는 어떻게 연습해요? | new |
| prac-7 | What's a funny mistake you've made while speaking another language? | 다른 언어로 말하다가 했던 재미있는 실수가 있다면 뭐예요? | new |
| prac-8 | What slang or casual expressions should I know? | 알아 두면 좋은 유행어나 일상 표현이 뭐예요? | new |
| prac-9 | What goal do you have for your language learning this year? | 올해 언어 공부 목표가 뭐예요? | new |
| **Travel / 여행** | | | |
| trav-1 | What's the best trip you've ever taken? | 지금까지 가 본 여행 중에 최고는 어디였어요? | new |
| trav-2 | If you could travel anywhere tomorrow, where would you go? | 내일 어디든 갈 수 있다면 어디로 가고 싶어요? | new |
| trav-3 | What's your ideal way to spend a vacation? | 가장 이상적인 휴가는 어떤 모습이에요? | new |
| trav-4 | What's a spot near you that you'd show a visitor? | 누가 놀러 오면 꼭 보여 주고 싶은 근처 명소가 어디예요? | new |
| trav-5 | What's something you always pack when you travel? | 여행 갈 때 항상 챙기는 물건이 뭐예요? | new |
| trav-6 | What's a travel story you like to tell? | 자주 이야기하는 여행 에피소드가 있다면 뭐예요? | new |
| trav-7 | If I visited, where would you suggest for a day trip? | 제가 놀러 간다면 당일치기로 어디를 추천해요? | new |
| trav-8 | What country would you love to visit someday, and why? | 언젠가 꼭 가 보고 싶은 나라가 어디예요? 이유도 궁금해요. | new |
| trav-9 | How do you like to get around when you travel? | 여행할 때 주로 어떻게 이동하는 걸 좋아해요? | new |
| **Daily life / 일상** | | | |
| day-1 | What does a usual weekday look like for you? | 평일은 보통 어떻게 보내요? | new |
| day-2 | What's the first thing you do in the morning? | 아침에 일어나면 제일 먼저 뭐 해요? | new |
| day-3 | How do you like to relax after a long day? | 힘든 하루를 보낸 뒤에는 어떻게 쉬어요? | new |
| day-4 | What's the weather like where you are today? | 오늘 그쪽 날씨는 어때요? | new |
| day-5 | What's something you're trying to make a habit? | 요즘 습관으로 만들고 있는 게 뭐예요? | new |
| day-6 | What did you do last weekend? | 지난 주말에 뭐 했어요? | new |
| day-7 | What are your plans for this weekend? | 이번 주말 계획이 뭐예요? | new |
| day-8 | What app do you use the most every day? | 매일 가장 많이 쓰는 앱이 뭐예요? | new |
| day-9 | What's your favorite time of day, and why? | 하루 중에 가장 좋아하는 시간은 언제예요? 왜요? | new |
| **Movies, music & K-content / 영화·음악·K-콘텐츠** | | | |
| ent-1 | What's a drama or show you'd recommend? | 추천하고 싶은 드라마나 예능이 뭐예요? | new |
| ent-2 | What song have you been listening to a lot lately? | 요즘 자주 듣는 노래가 뭐예요? | new |
| ent-3 | What movie could you watch again and again? | 몇 번이고 다시 볼 수 있는 영화가 뭐예요? | new |
| ent-4 | Which actor or singer would you love to meet? | 만나 보고 싶은 배우나 가수가 누구예요? | new |
| ent-5 | What's a show from your country that I should watch? | 제가 꼭 봐야 할 그 나라 드라마나 프로그램이 뭐예요? | new |
| ent-6 | How do you usually find new music? | 새로운 음악은 보통 어떻게 찾아요? | new |
| ent-7 | What's the last movie you watched, and how was it? | 최근에 본 영화가 뭐예요? 어땠어요? | new |
| ent-8 | What song do you always sing at karaoke? | 노래방에 가면 꼭 부르는 노래가 뭐예요? | new |
| ent-9 | Which show or song has helped you learn the most? | 언어 공부에 가장 도움이 된 드라마나 노래가 뭐예요? | new |
| **School & work / 학교와 일** | | | |
| sw-1 | What are you studying or working on these days? | 요즘 어떤 공부나 일을 하고 있어요? | new |
| sw-2 | What subject did you enjoy most in school? | 학교 다닐 때 가장 좋아했던 과목이 뭐예요? | new |
| sw-3 | What's the best part of your day at school or work? | 학교나 직장에서 하루 중 가장 좋은 순간은 언제예요? | new |
| sw-4 | What did you want to be when you were a child? | 어렸을 때 꿈이 뭐였어요? | new |
| sw-5 | How do you stay focused when you study or work? | 공부하거나 일할 때 집중하는 방법이 뭐예요? | new |
| sw-6 | What's a skill you'd like to learn for the future? | 앞으로를 위해 배우고 싶은 기술이 뭐예요? | new |
| sw-7 | What's school life like where you live? | 사는 곳의 학교생활은 어때요? | new |
| sw-8 | How do you like to spend your lunch break? | 점심시간은 주로 어떻게 보내요? | new |
| sw-9 | What job would be fun to try for just one day? | 딱 하루만 해 보고 싶은 직업이 뭐예요? | new |
| **Would you rather / 둘 중에 고르기** | | | |
| wyr-1 | Would you rather spend a week in Seoul or in New York? | 일주일 동안 서울과 뉴욕 중에 어디에서 지내고 싶어요? | new |
| wyr-2 | Would you rather speak every language or play every instrument? | 모든 언어를 하는 것과 모든 악기를 연주하는 것 중에 뭐가 더 좋아요? | new |
| wyr-3 | Would you rather eat only Korean food or only Western food for a month? | 한 달 동안 한식만 먹기와 양식만 먹기 중에 뭘 고를래요? | new |
| wyr-4 | Would you rather live by the sea or in the mountains? | 바닷가와 산속 중에 어디에서 살고 싶어요? | new |
| wyr-5 | Would you rather travel to the past or to the future? | 과거와 미래 중에 어디로 여행하고 싶어요? | new |
| wyr-6 | Would you rather spend a day without your phone or without music? | 휴대폰 없는 하루와 음악 없는 하루 중에 뭘 고를래요? | new |
| wyr-7 | Would you rather be a famous singer or a famous actor? | 유명한 가수와 유명한 배우 중에 뭐가 되고 싶어요? | new |
| wyr-8 | Would you rather always be a little too hot or a little too cold? | 항상 조금 더운 것과 조금 추운 것 중에 뭐가 나아요? | new |
| wyr-9 | Would you rather learn to cook or learn to dance? | 요리 배우기와 춤 배우기 중에 뭘 해 보고 싶어요? | new |
