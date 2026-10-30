# Task 014 — AI tutor content: persona, scenario prompts, summary format (research)

| | |
|---|---|
| Source | Jira **D6KELE-29** "Define AI tutor features - Research" (Epic D6KELE-3, Sprint 1). Description written for D6KELE-43 (2026-10-23) |
| Specs | [features/ai-tutor.md](../features/ai-tutor.md) (Behavior 0–9, LLM Gateway contract, team decisions 2026-10-11), [data-model.md](../data-model.md) → `TutorScenario` / `TutorSession` / `TutorMessage` / `TutorVocabulary`, [api.md](../api.md) → "New endpoints — AI Tutor", [security.md](../security.md) → AI privacy, [features/voice.md](../features/voice.md) (mixed-language speech), [design/ui-spec.md](../design/ui-spec.md) → `/tutor/:sessionId/summary`, Iteration Plan Feature 1 US1 and Feature 2 US1/US2 |
| Owner / reviewers | Owner: Davis Ryan. Reviewers: Dr. Kim (Korean prompts and persona), Brock Stoller (D6KELE-27 prompt quality testing), owners of D6KELE-12/15/32 (Sprint 2 code that uses this content), Ryan Walker (D6KELE-25 model choice) |
| Branch | `task/014-tutor-research` |
| Plan | [014-tutor-research-plan.md](014-tutor-research-plan.md) |
| Depends on | Nothing. The specs it builds on are on `main` |

## Why

The Sprint 2 tutor tickets need finished content before they can be built: the seeder needs 14 `systemPrompt`s, the frontend needs a persona and a summary layout, and the backend needs to know what the end-of-session recap contains. Writing this once, reviewed by the client, stops each ticket from inventing its own version.

## Scope

**In scope**

1. **Persona:** tutor name, short personality description and an avatar idea, in English and Korean (ai-tutor.md Behavior 0). Copy reviewed by Dr. Kim.
2. **Scenario prompts:** `systemPrompt` text for the 7 starter scenarios × 2 target languages (14 rows, data-model.md → `TutorScenario`), with the shared tutor rules (Behavior 8). Titles in English and Korean. Delivered as `docs/research/tutor-scenarios.md`, ready to paste into the Sprint 2 seeder.
3. **Summary format:** what the end-of-session summary looks like (IP F2 US2 AC2), as an example JSON plus a rendered mock.
4. **Gap check:** compare ai-tutor.md and api.md against IP Feature 1/2 ACs. List open questions as `TODO(team)` with options and a recommendation.
5. **Client review:** meet with Dr. Kim to review the Korean prompts and the persona, and record his feedback in the doc.

**Out of scope**

- Code (Sprint 2: D6KELE-12/15/32).
- Model choice (D6KELE-25).
- Prompt quality testing (D6KELE-27). Share the draft prompts with Brock instead.

## Acceptance criteria

1. The doc with the persona, 14 scenario prompts and the summary example is merged.
2. Dr. Kim's review is recorded (approved, or changes listed).
3. Open questions are listed with recommendations, and none are decided silently.
