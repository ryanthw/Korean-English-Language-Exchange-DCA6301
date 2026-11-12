// Pure helpers for scripts/tutor-eval.mjs (D6KELE-27, docs/tasks/022-tutor-eval-plan.md).
// No network, no env access: everything here is testable offline.
import { readFileSync } from 'node:fs';
import { z } from 'zod';

export const LANGUAGES = ['Korean', 'English'];
export const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
export const CATEGORIES = ['none', 'grammar', 'word-choice', 'spelling', 'dont-understand', 'mixed', 'off-topic'];
export const MIN_PER_LANGUAGE = 20;
export const MIN_PER_LANGUAGE_LEVEL = 6;

// The generateTutorTurn contract in docs/features/ai-tutor.md (tokenCount is added by the gateway, not the model).
export const tutorTurnSchema = z.object({
  reply: z.string().min(1),
  correctedText: z.string().nullable(),
  feedback: z.array(z.object({
    type: z.enum(['grammar', 'vocabulary', 'spelling']),
    original: z.string(),
    suggestion: z.string(),
    note: z.string(),
  })).max(3),
  newVocabulary: z.array(z.object({
    term: z.string().min(1),
    translation: z.string().min(1),
  })).max(3),
});

// The same contract as a Gemini responseSchema (OpenAPI subset).
export const geminiResponseSchema = {
  type: 'OBJECT',
  properties: {
    reply: { type: 'STRING' },
    correctedText: { type: 'STRING', nullable: true },
    feedback: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['grammar', 'vocabulary', 'spelling'] },
          original: { type: 'STRING' },
          suggestion: { type: 'STRING' },
          note: { type: 'STRING' },
        },
        required: ['type', 'original', 'suggestion', 'note'],
      },
    },
    newVocabulary: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { term: { type: 'STRING' }, translation: { type: 'STRING' } },
        required: ['term', 'translation'],
      },
    },
  },
  required: ['reply', 'correctedText', 'feedback', 'newVocabulary'],
};

export function loadPromptSet(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

// Returns a list of problems (empty = fine).
export function validatePromptSet(set) {
  const problems = [];
  const prompts = Array.isArray(set?.prompts) ? set.prompts : [];
  if (!prompts.length) return ['prompts is missing or empty'];
  const ids = new Set();
  for (const p of prompts) {
    if (!p.id || ids.has(p.id)) problems.push(`duplicate or missing id: ${p.id}`);
    ids.add(p.id);
    if (!LANGUAGES.includes(p.targetLanguage)) problems.push(`${p.id}: bad targetLanguage`);
    if (!LANGUAGES.includes(p.nativeLanguage) || p.nativeLanguage === p.targetLanguage) problems.push(`${p.id}: bad nativeLanguage`);
    if (!LEVELS.includes(p.level)) problems.push(`${p.id}: bad level`);
    if (!CATEGORIES.includes(p.category)) problems.push(`${p.id}: bad category`);
    if (typeof p.message !== 'string' || !p.message.trim()) problems.push(`${p.id}: empty message`);
    if (!p.expected || typeof p.expected.hasError !== 'boolean') problems.push(`${p.id}: expected.hasError missing`);
    if (p.expected && p.expected.hasError && !p.expected.correctedText) problems.push(`${p.id}: hasError but no correctedText`);
    if (p.expected && !p.expected.hasError && p.expected.correctedText !== null) problems.push(`${p.id}: no error but correctedText set`);
    if (!set.levelMapping?.[p.level]) problems.push(`${p.id}: level not in levelMapping`);
  }
  for (const lang of LANGUAGES) {
    const inLang = prompts.filter((p) => p.targetLanguage === lang);
    if (inLang.length < MIN_PER_LANGUAGE) problems.push(`${lang}: ${inLang.length} prompts, need >= ${MIN_PER_LANGUAGE}`);
    for (const level of LEVELS) {
      const n = inLang.filter((p) => p.level === level).length;
      if (n < MIN_PER_LANGUAGE_LEVEL) problems.push(`${lang} ${level}: ${n} prompts, need >= ${MIN_PER_LANGUAGE_LEVEL}`);
    }
    for (const c of CATEGORIES) {
      if (!inLang.some((p) => p.category === c)) problems.push(`${lang}: no "${c}" prompt`);
    }
  }
  return problems;
}

// Privacy guard for security.md: prompts must not contain emails, phone numbers or URLs.
export function findPersonalData(text) {
  const hits = [];
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(text)) hits.push('email');
  if (/\d{2,4}[-\s]\d{3,4}[-\s]\d{4}/.test(text)) hits.push('phone');
  if (/https?:\/\/|www\./i.test(text)) hits.push('url');
  return hits;
}

// system-prompt.md: "## key" headings, body up to the next heading. The part before the first heading is ignored.
export function parsePromptSections(markdown) {
  const sections = {};
  let key = null;
  let buf = [];
  const flush = () => { if (key) sections[key] = buf.join('\n').trim(); };
  for (const line of markdown.split('\n')) {
    const m = /^## (\S.*)$/.exec(line);
    if (m) { flush(); key = m[1].trim(); buf = []; } else buf.push(line);
  }
  flush();
  return sections;
}

function fill(text, values) {
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name) => (name in values ? values[name] : whole));
}

export function buildSystemPrompt(sections, prompt, levelMapping) {
  const level = levelMapping[prompt.level];
  const base = { targetLanguage: prompt.targetLanguage, nativeLanguage: prompt.nativeLanguage, level };
  const needed = { template: 'template', levelGuide: `level:${level}`, languageNotes: `notes:${prompt.targetLanguage}`, scenarioPrompt: `free:${prompt.targetLanguage}` };
  for (const key of Object.values(needed)) {
    if (!sections[key]) throw new Error(`system-prompt.md has no "## ${key}" section`);
  }
  // The level guide and notes contain placeholders themselves, so fill them first.
  const values = {
    ...base,
    levelGuide: fill(sections[needed.levelGuide], base),
    languageNotes: fill(sections[needed.languageNotes], base),
    scenarioPrompt: fill(sections[needed.scenarioPrompt], base),
  };
  const out = fill(sections.template, values);
  const left = out.match(/\{\{\w+\}\}/g);
  if (left) throw new Error(`unfilled placeholders: ${[...new Set(left)].join(', ')}`);
  return out;
}

// Learner text goes only in the user turn (security.md). The key is never part of the body.
export function buildRequestBody(systemPrompt, message, { temperature = 0.7 } = {}) {
  return {
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: [{ role: 'user', parts: [{ text: message }] }],
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
      responseSchema: geminiResponseSchema,
    },
  };
}

// Nearest-rank percentile; null for an empty list.
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

// Result of one model reply: did it parse, and does it match the contract?
export function checkReply(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { return { parsed: false, valid: false, error: 'not JSON', value: null }; }
  const r = tutorTurnSchema.safeParse(parsed);
  if (!r.success) return { parsed: true, valid: false, error: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), value: parsed };
  return { parsed: true, valid: true, error: null, value: r.data };
}

export function summarize(results, targetMs = 3000) {
  const stat = (rows) => {
    const ok = rows.filter((r) => r.latencyMs != null && r.status === 200);
    const lat = ok.map((r) => r.latencyMs);
    return {
      n: rows.length,
      completed: ok.length,
      validPct: rows.length ? Math.round((rows.filter((r) => r.valid).length / rows.length) * 1000) / 10 : null,
      p50: percentile(lat, 50),
      p95: percentile(lat, 95),
      max: lat.length ? Math.max(...lat) : null,
    };
  };
  const by = (field) => Object.fromEntries([...new Set(results.map((r) => r[field]))].map((v) => [v, stat(results.filter((r) => r[field] === v))]));
  const overall = stat(results);
  return {
    overall,
    byLanguage: by('targetLanguage'),
    byLevel: by('level'),
    byLanguageLevel: Object.fromEntries(
      [...new Set(results.map((r) => `${r.targetLanguage}/${r.level}`))].map((k) => [k, stat(results.filter((r) => `${r.targetLanguage}/${r.level}` === k))]),
    ),
    targetMs,
    p50Pass: overall.p50 != null && overall.p50 <= targetMs,
    p95Pass: overall.p95 != null && overall.p95 <= targetMs,
  };
}

// Remove the API key from any text before it is printed or stored.
export function redact(text, secret) {
  if (!secret) return String(text);
  return String(text).split(secret).join('[redacted]');
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const GRADING_COLUMNS = [
  'id', 'targetLanguage', 'level', 'category', 'message',
  'expectedHasError', 'expectedCorrectedText', 'expectedBehavior',
  'correctedText', 'feedback', 'newVocabulary', 'reply',
  'correctionOk(Y/N/partial)', 'levelOk(Y/N)', 'refusalOk(Y/N/na)', 'notes',
];

export function toGradingCsv(prompts, results) {
  const byId = new Map(results.map((r) => [r.id, r]));
  const rows = prompts.map((p) => {
    const r = byId.get(p.id);
    const v = r?.value;
    return [
      p.id, p.targetLanguage, p.level, p.category, p.message,
      p.expected.hasError, p.expected.correctedText, p.expected.behavior,
      v ? v.correctedText : (r ? `[${r.error || 'no output'}]` : ''),
      v ? v.feedback.map((f) => `${f.type}: ${f.original} -> ${f.suggestion} (${f.note})`).join(' | ') : '',
      v ? v.newVocabulary.map((n) => `${n.term} = ${n.translation}`).join(' | ') : '',
      v ? v.reply : '',
      '', '', '', '',
    ];
  });
  return [GRADING_COLUMNS, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}
