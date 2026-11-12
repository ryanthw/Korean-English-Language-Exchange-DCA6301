import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  loadPromptSet, validatePromptSet, findPersonalData, parsePromptSections, buildSystemPrompt,
  buildRequestBody, percentile, checkReply, summarize, redact, toGradingCsv, tutorTurnSchema,
} from '../scripts/lib/tutorEval.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const evalDir = join(here, '..', '..', '..', 'docs', 'research', 'tutor-eval');
const set = loadPromptSet(join(evalDir, 'prompts.json'));
const sections = parsePromptSections(readFileSync(join(evalDir, 'system-prompt.md'), 'utf8'));

const goodTurn = { reply: 'Nice!', correctedText: null, feedback: [], newVocabulary: [{ term: 'a', translation: 'b' }] };

describe('prompt set', () => {
  test('is valid and large enough', () => {
    assert.deepEqual(validatePromptSet(set), []);
  });

  test('has at least 20 prompts per language and 6 per language and level', () => {
    for (const lang of ['Korean', 'English']) {
      const inLang = set.prompts.filter((p) => p.targetLanguage === lang);
      assert.ok(inLang.length >= 20, lang);
      for (const level of ['Beginner', 'Intermediate', 'Advanced']) {
        assert.ok(inLang.filter((p) => p.level === level).length >= 6, `${lang} ${level}`);
      }
    }
  });

  test('contains no emails, phone numbers or URLs', () => {
    for (const p of set.prompts) assert.deepEqual(findPersonalData(JSON.stringify(p)), [], p.id);
  });

  test('validatePromptSet reports problems', () => {
    const bad = { levelMapping: set.levelMapping, prompts: [{ ...set.prompts[0] }, { ...set.prompts[0], level: 'Nope' }] };
    const problems = validatePromptSet(bad);
    assert.ok(problems.some((m) => m.includes('duplicate')));
    assert.ok(problems.some((m) => m.includes('bad level')));
    assert.ok(problems.some((m) => m.includes('need >=')));
  });

  test('findPersonalData spots an email, a phone number and a URL', () => {
    assert.deepEqual(findPersonalData('mail me at a.b@example.com'), ['email']);
    assert.deepEqual(findPersonalData('call 010-1234-5678'), ['phone']);
    assert.deepEqual(findPersonalData('see https://example.com'), ['url']);
    assert.deepEqual(findPersonalData('저는 학생이에요.'), []);
  });
});

describe('request building', () => {
  test('fills every placeholder for every prompt', () => {
    for (const p of set.prompts) {
      const sys = buildSystemPrompt(sections, p, set.levelMapping);
      assert.doesNotMatch(sys, /\{\{\w+\}\}/, p.id);
      assert.ok(sys.includes(`their level in ${p.targetLanguage} is ${set.levelMapping[p.level]}`), p.id);
    }
  });

  test('maps Advanced to Proficient', () => {
    const p = set.prompts.find((x) => x.level === 'Advanced');
    assert.match(buildSystemPrompt(sections, p, set.levelMapping), /LEVEL: Proficient/);
  });

  test('keeps the learner message out of the system instruction and the key out of the body', () => {
    const p = set.prompts[0];
    const sys = buildSystemPrompt(sections, p, set.levelMapping);
    const body = buildRequestBody(sys, p.message);
    assert.ok(!body.systemInstruction.parts[0].text.includes(p.message));
    assert.equal(body.contents[0].role, 'user');
    assert.equal(body.contents[0].parts[0].text, p.message);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.doesNotMatch(JSON.stringify(body), /api[-_]?key/i);
  });

  test('throws when a section is missing', () => {
    assert.throws(() => buildSystemPrompt({ template: 'x' }, set.prompts[0], set.levelMapping), /no "## /);
  });
});

describe('results', () => {
  test('percentile uses nearest rank', () => {
    const v = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
    assert.equal(percentile(v, 50), 500);
    assert.equal(percentile(v, 95), 1000);
    assert.equal(percentile([42], 95), 42);
    assert.equal(percentile([], 50), null);
  });

  test('tutorTurnSchema accepts a valid turn and rejects broken ones', () => {
    assert.ok(tutorTurnSchema.safeParse(goodTurn).success);
    assert.ok(!tutorTurnSchema.safeParse({ ...goodTurn, reply: undefined }).success);
    assert.ok(!tutorTurnSchema.safeParse({ ...goodTurn, feedback: [{ type: 'style', original: 'a', suggestion: 'b', note: 'c' }] }).success);
    const four = Array.from({ length: 4 }, () => ({ type: 'grammar', original: 'a', suggestion: 'b', note: 'c' }));
    assert.ok(!tutorTurnSchema.safeParse({ ...goodTurn, feedback: four }).success);
  });

  test('checkReply separates parse failures from schema failures', () => {
    assert.deepEqual(checkReply(JSON.stringify(goodTurn)).valid, true);
    assert.deepEqual(checkReply('not json'), { parsed: false, valid: false, error: 'not JSON', value: null });
    const r = checkReply(JSON.stringify({ reply: 'x' }));
    assert.equal(r.parsed, true);
    assert.equal(r.valid, false);
  });

  test('summarize groups by language and level and checks the 3 s target', () => {
    const rows = [
      { targetLanguage: 'Korean', level: 'Beginner', status: 200, latencyMs: 1000, valid: true },
      { targetLanguage: 'Korean', level: 'Beginner', status: 200, latencyMs: 4000, valid: false },
      { targetLanguage: 'English', level: 'Advanced', status: 200, latencyMs: 2000, valid: true },
      { targetLanguage: 'English', level: 'Advanced', status: 429, latencyMs: 300, valid: false },
    ];
    const s = summarize(rows);
    assert.equal(s.overall.n, 4);
    assert.equal(s.overall.completed, 3);
    assert.equal(s.overall.validPct, 50);
    assert.equal(s.overall.p50, 2000);
    assert.equal(s.overall.p95, 4000);
    assert.equal(s.p50Pass, true);
    assert.equal(s.p95Pass, false);
    assert.equal(s.byLanguage.Korean.n, 2);
    assert.equal(s.byLanguageLevel['English/Advanced'].completed, 1);
  });

  test('redact removes the secret', () => {
    assert.equal(redact('bad key SECRET123 here', 'SECRET123'), 'bad key [redacted] here');
    assert.equal(redact('nothing', undefined), 'nothing');
  });

  test('toGradingCsv has a header, one row per prompt and escapes commas and quotes', () => {
    const prompts = [{ ...set.prompts[0], message: 'a, "b"' }, set.prompts[1]];
    const results = [{ id: prompts[0].id, value: { ...goodTurn, reply: 'line1\nline2' } }];
    const csv = toGradingCsv(prompts, results);
    const lines = csv.trimEnd().split('\n');
    assert.ok(lines[0].startsWith('id,targetLanguage'));
    assert.ok(csv.includes('"a, ""b"""'));
    assert.ok(csv.includes('"line1\nline2"'));
    assert.equal(csv.split(prompts[1].id).length - 1 >= 1, true);
  });
});

describe('tutor-eval.mjs', () => {
  test('--dry-run builds all requests without a key or network', () => {
    const env = { ...process.env };
    delete env.GEMINI_API_KEY;
    const out = execFileSync(process.execPath, [join(here, '..', 'scripts', 'tutor-eval.mjs'), '--dry-run'], { env, encoding: 'utf8' });
    assert.match(out, /Dry run OK: 48 requests/);
  });

  test('refuses to run for real without a key', () => {
    const env = { ...process.env, GEMINI_API_KEY: '' };
    assert.throws(
      () => execFileSync(process.execPath, [join(here, '..', 'scripts', 'tutor-eval.mjs'), '--limit', '1'], { env, encoding: 'utf8', stdio: 'pipe' }),
      (e) => /GEMINI_API_KEY is not set/.test(e.stderr),
    );
  });
});
