// Builds the AI Tutor's system instruction (tasks/026-tutor-backend.md; tutor-scenarios.md
// "How to use this document" and sections 2–4). Pure: no DB, no AI.
//
// Order: 2.1 identity (with the scenario or free-conversation prompt) → 2.2 rules →
// "LEVEL: <level>" + the 2.3 row → 2.4a/2.4b language notes → 2.5 corrections → 2.6 output.
// The LLM Gateway appends INPUT MODE / SUMMARIZE OLDER TURNS (task 025, D3).
// Only the placeholders below are filled in: never names, emails or other profile fields (security.md).

import {
  IDENTITY,
  CONVERSATION_RULES,
  LEVEL_GUIDE,
  KOREAN_NOTES,
  ENGLISH_NOTES,
  CORRECTIONS,
  OUTPUT,
  FREE_CONVERSATION_KOREAN,
  FREE_CONVERSATION_ENGLISH,
} from '../data/tutorPromptText.js';

export const TUTOR_LANGUAGES = Object.freeze(['Korean', 'English']);
export const PROFICIENCY_LEVELS = Object.freeze(['Beginner', 'Elementary', 'Intermediate', 'Proficient', 'Fluent']);

const FREE_CONVERSATION = { Korean: FREE_CONVERSATION_KOREAN, English: FREE_CONVERSATION_ENGLISH };
const LANGUAGE_NOTES = { Korean: KOREAN_NOTES, English: ENGLISH_NOTES };

const canonical = (value, allowed) => {
  if (typeof value !== 'string') return null;
  const wanted = value.trim().toLowerCase();
  return allowed.find((item) => item.toLowerCase() === wanted) ?? null;
};

/** 'Korean' / 'English' for a profile's language value (any case), or null. */
export const normalizeLanguage = (value) => canonical(value, TUTOR_LANGUAGES);

/** One of PROFICIENCY_LEVELS for a profile's proficiency value (any case), or null. */
export const normalizeLevel = (value) => canonical(value, PROFICIENCY_LEVELS);

/**
 * The language feedback and glosses are written in: the learner's native language, or English when
 * it's missing or the same as the target language (G6, task 026 D7).
 */
export function feedbackLanguage(nativeLanguage, targetLanguage) {
  const native = typeof nativeLanguage === 'string' ? nativeLanguage.trim() : '';
  if (!native || native.toLowerCase() === String(targetLanguage).toLowerCase()) return 'English';
  return normalizeLanguage(native) ?? native;
}

/** Fills {{name}} placeholders in one pass, so text inside a filled-in value is never re-scanned. */
export function fillPlaceholders(text, values) {
  return text.replace(/\{\{(\w+)\}\}/g, (match, name) => {
    if (!(name in values)) throw new Error(`tutorPrompts: no value for {{${name}}}`);
    return values[name];
  });
}

/**
 * The full system instruction for a session.
 * @param {{ targetLanguage: string, nativeLanguage?: string|null, level: string, scenarioPrompt?: string|null }} input
 *   scenarioPrompt is TutorScenario.systemPrompt, or null/undefined for free conversation.
 */
export function buildSystemPrompt({ targetLanguage, nativeLanguage, level, scenarioPrompt = null }) {
  const target = normalizeLanguage(targetLanguage);
  const lvl = normalizeLevel(level);
  if (!target) throw new TypeError(`tutorPrompts: unsupported target language "${targetLanguage}"`);
  if (!lvl) throw new TypeError(`tutorPrompts: unsupported level "${level}"`);

  const values = {
    targetLanguage: target,
    nativeLanguage: feedbackLanguage(nativeLanguage, target),
    level: lvl,
  };
  const scenario = typeof scenarioPrompt === 'string' && scenarioPrompt.trim() ? scenarioPrompt.trim() : FREE_CONVERSATION[target];

  return [
    fillPlaceholders(IDENTITY, { ...values, scenarioPrompt: scenario }),
    fillPlaceholders(CONVERSATION_RULES, values),
    `LEVEL: ${lvl}\n${fillPlaceholders(LEVEL_GUIDE[lvl], values)}`,
    LANGUAGE_NOTES[target],
    fillPlaceholders(CORRECTIONS, values),
    fillPlaceholders(OUTPUT, values),
  ].join('\n\n');
}
