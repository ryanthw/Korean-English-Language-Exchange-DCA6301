# LangMatch Project Specifications (Team DCA-6301, Fall 2026)

These documents describe **what** we are building on top of the inherited LangMatch v5.0.0 so that a developer (human or agent) can implement it without making design decisions on the team's behalf. How an agent should *work* in this repo is in [`/AGENTS.md`](../AGENTS.md).

## Source of truth

1. **[LangMatch_Detailed_Design_Document_v2.pdf](LangMatch_Detailed_Design_Document_v2.pdf)** (DDD) — the team's approved design. Section references below (e.g. "DDD Table 6") point into it.
2. **[Iteration_Plan_DCA-6301.pdf](Iteration_Plan_DCA-6301.pdf)** (IP) — the team's user stories and acceptance criteria. The specs implement its stories. Where the IP and the DDD disagree, the specs follow the DDD unless the team decided otherwise (see "Differences" below).
3. **The Markdown specs in this folder** — the implementation-level breakdown of the DDD and IP. If one of them contradicts the DDD, the DDD wins. Fix the Markdown and tell the team.
4. **The code** — describes v5.0.0 as it is today. Where the code and the specs differ, the specs describe the *target* and the code describes the *current state*. Each spec marks this with **Current (v5)** and **Target** labels.

Items marked **`TODO(team)`** are open decisions. Do not resolve them in code; ask the team.

## Index

| Document | What it answers |
|---|---|
| [architecture.md](architecture.md) | Components, layers, technology choices, and where new code goes |
| [data-model.md](data-model.md) | Tables, relationships, and the new Tutor / Dashboard tables |
| [api.md](api.md) | REST conventions, error format, and the new endpoint contracts |
| [security.md](security.md) | Auth/session design, authorization rules, AI privacy, uploads, secrets |
| [features/ai-tutor.md](features/ai-tutor.md) | AI Chatbot Tutor (capstone feature) |
| [features/voice.md](features/voice.md) | Voice conversation with the tutor (Web Speech API) |
| [features/home-dashboard.md](features/home-dashboard.md) | Personalized Home Dashboard |
| [features/matching.md](features/matching.md) | Improvements to the existing partner matching |
| [features/writing-journal.md](features/writing-journal.md) | Writing Journal: a daily entry with AI grammar feedback (client request, not in the DDD) |
| [design/ui-spec.md](design/ui-spec.md) | Design system, i18n, and UI rules |
| [design/user-flows.md](design/user-flows.md) | Key user flows for the new features |
| [development.md](development.md) | How to run, test, and verify changes; repository hygiene |
| [tasks/](tasks/) | Implementation tasks with acceptance criteria and reviewed agent plans |
| [research/](research/) | Research write-ups backing design decisions (e.g. [llm-options.md](research/llm-options.md): tutor LLM choice and free-tier capacity) |

## Goals and requirement IDs (DDD Table 2)

| Goal | Requirement | Spec |
|---|---|---|
| AI Tutor for asynchronous practice (capstone) | R-05, Iteration Plan Feature 2 | features/ai-tutor.md |
| Conversational voice practice | R-02, Iteration Plan Feature 1 | features/voice.md |
| Motivating home dashboard | Iteration Plan Feature 3 | features/home-dashboard.md |
| Better partner matching | R-01 | features/matching.md |
| Daily writing practice | Client request after the tech demo (not in the DDD) | features/writing-journal.md |
| Bilingual, extensible UI | R-03, R-04 | design/ui-spec.md |
| Free to operate and secure | Client constraints | architecture.md, security.md |

## Iteration Plan traceability

| Iteration Plan item | Spec |
|---|---|
| Global Setup & Infrastructure (branch/PR conventions, linting, type checking, CI; global acceptance criteria). | [development.md](development.md), `/.github/workflows/ci.yml`, [AGENTS.md](../AGENTS.md) |
| Feature 1 Voice, US1 (AC 1–6) | [features/voice.md](features/voice.md) |
| Feature 2 AI Chatbot Tutor, US1 (AC 1–8), US2 (AC 1–4) | [features/ai-tutor.md](features/ai-tutor.md) (AC-by-AC mapping in its Acceptance section) |
| Feature 3 Dashboard, US1 (AC 1–9), US2 (AC 1–6) | [features/home-dashboard.md](features/home-dashboard.md) |
| (Not in IP) Partner matching improvement | [features/matching.md](features/matching.md), from DDD Table 2 / R-01 |
| (Not in IP) Server-side sessions | [tasks/001-session-auth.md](tasks/001-session-auth.md), from DDD Security Considerations. Prerequisite for saved per-user tutor history (Tutor US2 AC3) and per-user AI limits |

## Differences between the Iteration Plan and these specs (deliberate)

| # | Iteration Plan says | Specs say | Why |
|---|---|---|---|
| 1 | Voice: backend implements text↔audio | Browser Web Speech API. The server only sees text | DDD Table 3: free, no server load, no audio stored. Whisper is too slow on shared hosting |
| 2 | Voice AC 2: auto-detect / mixed Korean–English | Recognition uses the target language. Mixed speech is best-effort | The Web Speech API can't auto-detect language |
| 3 | Tutor AC 6: "not just the last 10 messages" | Last 12 turns + a running summary of older turns | Keeps whole-session context within the free-tier token budget |
| 4 | Dashboard: no activity feed | Activity feed included (20 items) | DDD Table 5 |
| 5 | Global Setup: no authentication item | Task 001 adds server-side sessions first | DDD security design. The tutor/dashboard need a trusted user identity. **Team: add an "Authentication / sessions" row to the IP's Global Setup** |
| 6 | Global AC: "database can be created using the migration/setup process" | Works via the bundled SQL import + `npm run migrate`. Migrations alone fail on an empty DB | Inherited v5 migration-order bug (development.md → Known issues) |
| 7 | Global Setup: create a project board | No project board | Team decision (2026-10-11): not used this semester. Work is tracked through the task files in [tasks/](tasks/) and pull requests |
| 8 | No Writing Journal | Writing Journal feature (Sprint 3) | Requested by the client (Dr. Kim) after the tech demo; specified in features/writing-journal.md (task 059) |
