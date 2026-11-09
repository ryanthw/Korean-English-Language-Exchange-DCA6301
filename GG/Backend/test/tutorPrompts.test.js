// Unit tests for the AI Tutor prompt builder (task 026, step 4).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as text from '../src/data/tutorPromptText.js';
import {
  buildSystemPrompt,
  feedbackLanguage,
  fillPlaceholders,
  normalizeLanguage,
  normalizeLevel,
  PROFICIENCY_LEVELS,
} from '../src/Service/tutorPrompts.js';

const require = createRequire(import.meta.url);
const { TUTOR_SCENARIOS } = require('../src/data/tutorScenarios.cjs');
const here = dirname(fileURLToPath(import.meta.url));
const doc = readFileSync(join(here, '../../../docs/research/tutor-scenarios.md'), 'utf8').replace(/\r\n/g, '\n');
const cafeKo = TUTOR_SCENARIOS.find((s) => s.slug === 'cafe-order-ko');

describe('prompt text matches tutor-scenarios.md', () => {
  it('copies every shared block word for word', () => {
    for (const name of ['IDENTITY', 'CONVERSATION_RULES', 'KOREAN_NOTES', 'ENGLISH_NOTES', 'CORRECTIONS', 'FREE_CONVERSATION_KOREAN', 'FREE_CONVERSATION_ENGLISH']) {
      assert.ok(doc.includes(`\`\`\`text\n${text[name]}\n\`\`\``), name);
    }
  });

  it('copies the output contract, without the "[proposed, Gn]" review markers', () => {
    assert.ok(!text.OUTPUT.includes('[proposed'));
    const start = doc.indexOf('```text\nOUTPUT\n') + '```text\n'.length;
    const fromDoc = doc.slice(start, doc.indexOf('\n```', start)).replace(/\s+\[proposed, G\d+\]$/gm, '');
    assert.equal(text.OUTPUT, fromDoc);
  });

  it('has a level-guide row for each of the five levels, as in the doc', () => {
    assert.deepEqual(Object.keys(text.LEVEL_GUIDE), [...PROFICIENCY_LEVELS]);
    for (const [level, row] of Object.entries(text.LEVEL_GUIDE)) assert.ok(doc.includes(`| ${level} | ${row} |`), level);
  });
});

describe('buildSystemPrompt', () => {
  const cafe = () => buildSystemPrompt({ targetLanguage: 'Korean', nativeLanguage: 'English', level: 'Beginner', scenarioPrompt: cafeKo.systemPrompt });

  it('assembles the sections in order with the scenario and the level row filled in', () => {
    const prompt = cafe();
    const order = ['You are Nuri', 'THIS SESSION:\nROLE: You are a friendly barista', 'CONVERSATION RULES', 'LEVEL: Beginner\nUse very short sentences',
      'KOREAN SPEECH LEVEL', 'CORRECTIONS', 'OUTPUT'].map((marker) => prompt.indexOf(marker));
    assert.ok(order.every((i) => i >= 0), `markers found: ${order}`);
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.ok(!prompt.includes('{{'), 'no unfilled placeholder');
    assert.ok(!prompt.includes('ENGLISH REGISTER'));
  });

  it('starts exactly like the assembled example in tutor-scenarios.md 4.1', () => {
    const start = doc.indexOf('```text\nYou are Nuri', doc.indexOf('### 4.1')) + '```text\n'.length;
    const exampleHead = doc.slice(start, doc.indexOf('\n\nCONVERSATION RULES', start));
    assert.ok(cafe().startsWith(exampleHead));
    // 4.1's level block too
    const levelStart = doc.indexOf('LEVEL: Beginner', start);
    const exampleLevel = doc.slice(levelStart, doc.indexOf('\n\nKOREAN SPEECH LEVEL', levelStart)).replace(/\n/g, ' ');
    assert.ok(cafe().replace(/\n/g, ' ').includes(exampleLevel));
  });

  it('includes only the matching level row', () => {
    const prompt = buildSystemPrompt({ targetLanguage: 'English', nativeLanguage: 'Korean', level: 'Fluent' });
    assert.ok(prompt.includes(`LEVEL: Fluent\n${text.LEVEL_GUIDE.Fluent}`));
    for (const level of PROFICIENCY_LEVELS.filter((l) => l !== 'Fluent')) assert.ok(!prompt.includes(text.LEVEL_GUIDE[level]), level);
  });

  it('uses the English notes and the free-conversation prompt for an English free session', () => {
    const prompt = buildSystemPrompt({ targetLanguage: 'English', nativeLanguage: 'Korean', level: 'Intermediate', scenarioPrompt: null });
    assert.ok(prompt.includes(`THIS SESSION:\n${text.FREE_CONVERSATION_ENGLISH}`));
    assert.ok(prompt.includes('ENGLISH REGISTER'));
    assert.ok(!prompt.includes('KOREAN SPEECH LEVEL'));
    assert.match(prompt, /native\nlanguage is Korean and their level in English is Intermediate/);
  });

  it('writes feedback in English when native = target or native is missing (G6)', () => {
    assert.equal(feedbackLanguage('Korean', 'Korean'), 'English');
    assert.equal(feedbackLanguage('', 'Korean'), 'English');
    assert.equal(feedbackLanguage(null, 'English'), 'English');
    assert.equal(feedbackLanguage('korean', 'English'), 'Korean');
    const prompt = buildSystemPrompt({ targetLanguage: 'Korean', nativeLanguage: 'Korean', level: 'Beginner' });
    assert.match(prompt, /written in\s+English/);
  });

  it('accepts profile values in any case and rejects unsupported ones', () => {
    assert.equal(normalizeLanguage(' korean '), 'Korean');
    assert.equal(normalizeLevel('proficient'), 'Proficient');
    assert.equal(normalizeLevel('Expert'), null);
    assert.ok(buildSystemPrompt({ targetLanguage: 'korean', nativeLanguage: 'english', level: 'beginner' }).includes('LEVEL: Beginner'));
    assert.throws(() => buildSystemPrompt({ targetLanguage: 'Japanese', nativeLanguage: 'English', level: 'Beginner' }), TypeError);
    assert.throws(() => buildSystemPrompt({ targetLanguage: 'Korean', nativeLanguage: 'English', level: 'Expert' }), TypeError);
  });

  it('never re-reads placeholders inside a filled-in value', () => {
    assert.equal(fillPlaceholders('A {{x}} B', { x: '{{y}}' }), 'A {{y}} B');
    const prompt = buildSystemPrompt({ targetLanguage: 'Korean', nativeLanguage: 'English', level: 'Beginner', scenarioPrompt: 'ROLE: say {{nativeLanguage}}' });
    assert.ok(prompt.includes('ROLE: say {{nativeLanguage}}'));
    assert.throws(() => fillPlaceholders('{{unknown}}', {}), /no value/);
  });

  it('every scenario builds at every level without leftover placeholders', () => {
    for (const scenario of TUTOR_SCENARIOS) {
      for (const level of PROFICIENCY_LEVELS) {
        const prompt = buildSystemPrompt({ targetLanguage: scenario.targetLanguage, nativeLanguage: scenario.targetLanguage === 'Korean' ? 'English' : 'Korean', level, scenarioPrompt: scenario.systemPrompt });
        assert.ok(!/\{\{\w+\}\}/.test(prompt), `${scenario.slug} ${level}`);
      }
    }
  });
});
