# LLM options for the AI Tutor (D6KELE-25)

**Status:** draft for team review · **Author:** Ryan Walker (with Claude Code) · **Date:** 2026-10-29 · **Epic:** D6KELE-2

**Question:** Which LLM backs the AI Tutor in Sprint 2, and does a free option cover our planned usage?

**Answer:**

- **Provider: the Gemini API free tier, behind the LLM Gateway.** This confirms DDD Table 3. Nothing here changes the DDD.
- **Model: `gemini-3.5-flash-lite`, not `gemini-2.5-flash-lite`.** The specs still name 2.5 as the default. Google no longer offers `gemini-2.5-flash-lite` to newly created projects and tells new projects to use 3.5 Flash-Lite instead (sections 2 and 3). Use `gemini-3.1-flash-lite` as a same-provider fallback, because each model has its own quota.
- **SDK: `@google/genai` in the new gateway.** The `@google/generative-ai` package the specs name is deprecated.
- **Capacity:** the free tier does **not** cover our per-user limits (50 tutor messages + 20 other AI calls per day) for more than a handful of users. The real ceiling is the quota shared by the whole Google project:
  - about **40 ten-message tutor sessions a day** on one model (about 80 with the fallback);
  - about **5–7 learners chatting at the same moment**.

  That is enough for a pilot or class-sized group whose usage is spread over the day. It is not enough for a whole class practicing at the same time (section 4).

Decisions this doc asks for are in section 7. Until the team agrees, everything here is a recommendation.

---

## 1. Requirements the model must meet

From the DDD, `docs/architecture.md`, `docs/features/ai-tutor.md` and `AGENTS.md`:

| # | Requirement | Source |
|---|---|---|
| R1 | **Free to operate.** No paid API, no paid or always-on hosting | DDD client constraints; AGENTS.md |
| R2 | **Fits Plesk shared hosting.** It runs one Node app under Passenger. We can't run a model there, add a second process, or use a GPU | architecture.md |
| R3 | **Good Korean and English**, including correcting a learner's grammar, word choice and spelling at five proficiency levels | ai-tutor.md; IP F2 |
| R4 | **≤ 3 s typical reply** (server receives the message → response sent) | DDD Table 2; IP F2 US1 AC7 |
| R5 | **Structured JSON output** (`reply, correctedText, feedback[], newVocabulary[]`, plus `contextSummary` per tutor-scenarios.md G11) | ai-tutor.md "LLM Gateway contract" |
| R6 | **Privacy and terms we can accept.** Only conversation text, scenario and level are sent. The terms must allow our users | security.md |
| R7 | **Enough quota** for the planned usage | ai-tutor.md NFR; api.md "AI rate limiting" |

## 2. Options compared

Quota numbers and terms were checked on 2026-10-29. Sources are in section 9.

| | **Gemini API free tier** (recommended) | Groq free tier | OpenRouter `:free` models | Self-hosted open model (Ollama + Llama/Qwen) |
|---|---|---|---|---|
| **Cost (R1)** | $0. No card needed | $0 | $0 for 50 req/day. 1,000/day needs a one-time $10 credit purchase, which breaks R1 | Model is free. Running it needs a GPU server or VPS, which isn't free |
| **Hosting fit (R2)** | HTTPS call from our existing Node app | HTTPS (OpenAI-compatible) | HTTPS (OpenAI-compatible) | **Not possible on Plesk shared hosting.** Needs a separate always-on server |
| **Free quota (R7)** | Per Google project, **per model**. Flash-Lite: **15 RPM, 500 RPD** (AI Studio, 2026-10-23). Resets at midnight Pacific | Per organization. `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`: **30 RPM, 1K RPD, 8K TPM, 200K TPD**. With ~3K tokens per tutor turn, that's only **~65 turns/day and 2–3 turns/minute** | **20 RPM, 50 RPD** per account. Free models "rotate out without warning" and are throttled at peak hours | Unlimited, but bounded by the hardware we don't have |
| **Korean quality (R3)** | Strong. Already used in v5 for the assistant and translator. DDD Table 3 lists it as a reason. D6KELE-27 measures it for the tutor | Qwen is multilingual. gpt-oss and Llama are English-first. Not measured | Depends on whichever free model is up that day | 7–8B models that fit cheap hardware are noticeably weaker in Korean |
| **Latency (R4)** | Flash-Lite is Google's low-latency tier. D6KELE-27 measures p50/p95 | Fastest of the hosted options (LPU hardware) | Varies by upstream provider. Queues at peak | CPU-only inference takes well over 3 s for a full reply |
| **Structured JSON (R5)** | Native `responseSchema` / JSON schema. We already depend on `zod` and `zod-to-json-schema` | JSON mode and structured outputs on some models | Depends on the model | Ollama supports JSON-schema `format` |
| **Data use (R6)** | Free tier: Google **may use prompts and responses to improve its products, and human reviewers may read them**. Paid tier: not used | Groq says it doesn't retain inference data by default | Free models' upstream providers may log prompts. Varies by model | Data stays on our server |
| **Terms (R6)** | Users must be **18+**. The API may not be used in an app "directed towards or … likely to be accessed by individuals under the age of 18". Paid-only for users in the EEA/CH/UK. See risks | Standard terms. Not reviewed in depth | Per-model | None |
| **Effort for us** | Lowest. v5 already calls Gemini, the specs and DDD assume it, and the team has keys | New provider and key. Second code path in the gateway | Same as Groq, plus unstable model IDs | Highest. Infrastructure we'd have to own and pay for |
| **Verdict** | **Use** | Keep as a documented contingency only (section 6) | Reject: 50/day is unusable and the free models are unstable | Reject: breaks R1 and R2 |

**Paid Gemini tier** isn't an option under R1, but it's the cheapest way out if the free quota is cut again or the data-use terms become a problem. Whether to pay is Dr. Kim's call (section 6).

## 3. Which Gemini model

| Model | Free tier (RPM / RPD) | Status | Use |
|---|---|---|---|
| `gemini-3.5-flash-lite` | 15 / 500 | **Stable.** Released 2026-07-21, no shutdown date. Google: "For any new projects, use our latest models: 3.5 Flash-Lite or 3.8 Flash" | **Primary** |
| `gemini-3.1-flash-lite` | 15 / 500 (separate quota) | Stable. Earliest shutdown 2027-05-07 (after this project ends) | **Fallback** when the primary's daily quota is used up |
| `gemini-2.5-flash-lite` (current spec default) | Not published. A freshly created project gets **404 "no longer available to new users"** | Not deprecated, "served until further notice", but closed to new projects | **Don't use as the default** |
| `gemini-3.5`/`3.6`/`3.7`/`3.8-flash` | 5 / **20** | Stable | Too little quota for the tutor |

Why the 2.5 default matters now: security.md requires rotating the v5 keys that leaked in git history. If the replacement key is made in a **new** Google project (for example, one owned by Dr. Kim for production), every call that defaults to `gemini-2.5-flash-lite` gets a 404. That includes the tutor, the v5 AI Assistant and the translator. Setting `GEMINI_MODEL` fixes the v5 callers without a code change.

Before release, D6KELE-27 must confirm that `gemini-3.5-flash-lite` meets the 3 s target and returns valid JSON in Korean and English. If it doesn't, run the same test set against `gemini-3.1-flash-lite`. Flash (non-Lite) isn't an option at 20 RPD.

## 4. Capacity estimate

### Assumptions

- **Quota:** 15 RPM and 500 RPD per model per Google project. Every API key in the project shares it, and so does every feature that uses the same model.
- **Calls per tutor session:** a session with *n* learner messages costs:
  - 1 call for the opening line;
  - *n* calls for the turns (the running summary rides along in the turn call, tutor-scenarios.md G11 (a));
  - 1 call for the end summary (skipped when there are no messages or no feedback items, G7).

  That's **n + 2** calls, so a typical 10-message session is **12 calls**. JSON-parse retries add a little (measured by D6KELE-27).
- **Tokens per turn:** roughly **2–3.5K tokens** (shared rules + scenario ≈ 1–1.5K, summary ≈ 150, 12 turns ≈ 800, output ≈ 300). At 15 RPM that's under 55K TPM, so **TPM is not the binding limit**. D6KELE-27 should record the real `usageMetadata` token counts.
- **Learner pace:** typing gives 2–3 messages a minute. Voice can be a bit faster.

### Results

| Scenario | One model (500 RPD) | Primary + fallback (1,000 RPD) |
|---|---|---|
| Learners each doing one 10-message session a day | **~41 daily active tutor users** | **~83** |
| Learners using their full per-user allowance (50 + 20 = 70 calls) | **7 users** use up the day's quota | **14 users** |
| Learners chatting at the same moment (15 RPM ÷ 2–3 msgs/min) | **5–7** | 5–7 per model (the fallback helps only if we also switch models on per-minute 429s) |

The AI Assistant and translator use the same `GEMINI_MODEL` today, so every assistant or translator call comes out of the tutor's 500.

### Does the free tier support the planned limits?

**No, not as user-facing allowances.** At 50 + 20 per user, 7 heavy users use up the project's whole day.

The per-user limits still protect against one user draining everything. But the quota that actually limits us is the project's: **~40 daily active tutor users** (or ~80 with the fallback model), and **~6 simultaneous learners**.

For the realistic first users, that's enough as long as usage is spread across the day. The first users are Dr. Kim's exchange students, tens of people across a 13-hour time difference. It is **not enough for a synchronous class activity**: 20 students starting the tutor at once will hit per-minute 429s within the first minute.

### What happens at the limit

Gemini returns HTTP 429 `RESOURCE_EXHAUSTED` with a `QuotaFailure` naming the quota that was hit (per-minute or per-day) and a `RetryInfo` delay. The gateway should handle it like this:

1. **Per-minute quota:** retry once after `RetryInfo.retryDelay` if it's short (≤ 2 s; fits the gateway's time budget, 20 s since D6KELE-124). Otherwise try the fallback model. If that fails too, return 429 `RATE_LIMITED` with `retryAfterSeconds` from Google.
2. **Per-day quota on the primary:** switch to the fallback model.
3. **Per-day quota on all models:** return 429 `RATE_LIMITED`. `retryAfterSeconds` is the time until **midnight Pacific** (Google's reset), not the learner's local midnight (our per-user limiter's reset). The UI can't tell "you've used your 50 today" from "the tutor is out of capacity today" unless the response says which one it is (see D1).

## 5. Privacy and terms

- **Data minimization is already in the specs** (security.md: only conversation text, scenario, language and level go to Gemini; names and emails never do). With the free tier this matters more: Google may keep the text, and people at Google may read it.
- **The current notice** says conversations are "processed by Google's Gemini AI". It doesn't mention that free-tier text can be used to improve Google's products or read by human reviewers. Whether to add that is a copy decision for the team and Dr. Kim (D3).
- **Age (18+).** Gemini API terms forbid use in a service "directed towards or … likely to be accessed by" people under 18. This applies to paid use too, so paying doesn't fix it. LangMatch is for university students, so this is likely fine. But only Dr. Kim can confirm that no under-18 users (for example, high-school outreach or exchange programs) are expected (D2).
- **"Professional or business purposes, not for consumer use."** This applies to the developer's own use of AI Studio and the API. Building an app for other people is the professional use it describes. Low risk, noted for completeness.
- **Regions.** Users in the EEA, Switzerland or the UK may only be served through the paid tier. Our users are in the US and Korea, so this doesn't apply today.

## 6. Risks

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| **Google cuts the free quota again.** Flash-Lite went from 1,500 to 500 RPD around October 2026, and Flash went to 20 RPD. Google no longer publishes free-tier numbers | Medium / High | Model is an env var. Same-provider fallback model. Record token use (`TutorMessage.tokenCount`). Check AI Studio's rate-limit page at the start of each sprint. Escape hatch: paid tier (Dr. Kim's decision) or Groq (needs a second gateway adapter; ~1 day) |
| **The chosen model is shut down mid-project** | Low (no shutdown date for 3.5 Flash-Lite; 3.1 not before 2027-05-07) / Medium | Env var. Watch Google's deprecations page |
| **3.5 Flash-Lite misses the 3 s target or gives weak Korean corrections** | Unknown until D6KELE-27 / High | D6KELE-27 tests 3.5 and 3.1 Flash-Lite. Shorter prompts. Fewer history turns |
| **Users under 18** | Low (university students) / High (terms violation) | D2: Dr. Kim confirms the audience. If minors are possible, raise with the team before release |
| **Shared quota between dev, test and production** | High if everyone uses one key / Medium | Each developer uses **their own** Google project and key for local work. Production gets its own project. Tests never call Gemini (development.md) |
| **Legacy SDK `@google/generative-ai` is deprecated** (repo renamed `deprecated-generative-ai-js`) | Certain / Low now, grows over time | New gateway uses `@google/genai`. Migrating the v5 callers stays a separate task (architecture.md rule 3) |

## 7. Decisions needed (`TODO(team)`)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | **Decided 2026-11-03 (task 025): (a).** How does the client tell "your daily limit" from "the tutor is at capacity"? | (a) Both are 429 `RATE_LIMITED`; add `scope: "user" \| "service"` to the error body (api.md change). (b) Upstream exhaustion becomes 503 `AI_UNAVAILABLE` with `retryAfterSeconds`. (c) No distinction | **(a).** The learner sees the right message ("You've practiced a lot today!" vs "The tutor is busy, try again later"), and it's one optional field |
| D2 | **Decided 2026-11-13 (Dr. Kim, D6KELE-64): no.** Are users under 18 possible? | Ask Dr. Kim | No re-plan needed: LangMatch is 18+ only. Nothing in the app says so yet; a sign-up age statement is a separate `TODO(team)` |
| D3 | **Decided 2026-11-13 (Dr. Kim, D6KELE-64): (b).** Add "may be reviewed to improve Google's services" to the tutor notice? | (a) Yes (EN/KO, Dr. Kim reviews the KO). (b) Keep current copy | We recommended (a); the client chose (b). The notices in security.md stay as they are |
| D4 | **Decided 2026-11-03 (task 025): (a)**, applied in D6KELE-8. If D6KELE-27 finds 3.5 Flash-Lite too slow or weak, only the env defaults change. Change the spec default model and add a fallback | (a) `GEMINI_MODEL=gemini-3.5-flash-lite`, new `GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite`. (b) Keep 2.5 | **(a)**, pending D6KELE-27's result. Applied in D6KELE-8 |
| D5 | Keep the per-user limits at 50 + 20? | (a) Keep; they're abuse caps, and the project quota is the real ceiling. (b) Lower to e.g. 30 + 10 so more users get a fair share | **(a)** for Sprint 2. Revisit with real `tokenCount` data, as api.md already says |
| D6 | Move the v5 assistant and translator to a different model so they don't spend the tutor's quota? | (a) Yes, a separate `GEMINI_ASSISTANT_MODEL` (e.g. 3.1 Flash-Lite). (b) No | **(b) for now.** It conflicts with using 3.1 as the tutor fallback. Revisit if assistant use is significant |

## 8. What this means for Sprint 2

- **D6KELE-8 (LLM setup and gateway):** Google projects and keys (dev and prod), model env vars, `llmGateway.js` on `@google/genai`, 429 handling and fallback as in section 4, spec updates for D4.
- **D6KELE-12 (tutor backend):** tables, routes, per-user limiter. Calls the gateway only.
- **D6KELE-32 (corrections, vocabulary, summary):** uses the gateway's structured output. One summary call per session.
- **D6KELE-15 (tutor frontend):** handles 429/503 with the copy from D1. Shows the notice from D3.
- **D6KELE-27 (Sprint 1, testing):** run the test set on `gemini-3.5-flash-lite` (and 3.1 if needed) and record token counts. That confirms or adjusts section 4.

## 9. Sources (accessed 2026-10-29)

- Google, *Gemini API rate limits*. Last updated 2026-10-28. Limits are per project. RPD resets at midnight Pacific. No per-model free-tier table; it points to AI Studio. https://ai.google.dev/gemini-api/docs/rate-limits
- Google, *Gemini API pricing*. Last updated 2026-10-28. Flash-Lite 3.1 and 3.5 are free on the free tier. "Used to improve our products: Yes" on the free tier. https://ai.google.dev/gemini-api/docs/pricing
- Google, *Gemini models* and *Deprecations*. Last updated 2026-10-28 and 2026-10-22. 3.5 Flash-Lite stable; 2.5 Flash-Lite "no shutdown date"; "for any new projects, use … 3.5 Flash-Lite or 3.8 Flash"; 3.1 Flash-Lite earliest shutdown 2027-05-07. https://ai.google.dev/gemini-api/docs/models · https://ai.google.dev/gemini-api/docs/deprecations
- Google, *Gemini API Additional Terms of Service*. Effective 2026-03-23. Age 18+, unpaid-services data use and human review, EEA/CH/UK paid-only. https://ai.google.dev/gemini-api/terms
- mnfst/awesome-free-llm-apis, PR #176. Merged 2026-10-23. Flash-Lite 3.1/3.5 free tier changed from 30 RPM / 1,500 RPD to **15 RPM / 500 RPD**, read from AI Studio on 2026-10-23. https://github.com/mnfst/awesome-free-llm-apis/pull/176
- AI Plug, *Gemini's free tier, measured*. Measured 2026-09-02 from 429 `quotaValue` fields on a new project. Flash-Lite 15 / 500, Flash 5 / 20, 2.5 models return 404 for new users. https://aiplug.work/en/blog/gemini-free-tier-limits
- Groq, *Rate limits*. No date on the page. The table may show the Developer plan. https://console.groq.com/docs/rate-limits · *Your data*: https://console.groq.com/docs/your-data
- OpenRouter, *Limits*. No date on the page. `:free` models: 20 RPM; 50 RPD (< 10 credits purchased) or 1,000 RPD. https://openrouter.ai/docs/api-reference/limits
- `@google/generative-ai` deprecation: npm/jsDelivr listing and the renamed GitHub repo `google-gemini/deprecated-generative-ai-js`. https://www.jsdelivr.com/package/npm/@google/generative-ai

**Not verified here:** our own project's numbers on https://aistudio.google.com/rate-limit (account-only page). Whoever owns the production key should screenshot it and add the date to this section before the doc is merged.
