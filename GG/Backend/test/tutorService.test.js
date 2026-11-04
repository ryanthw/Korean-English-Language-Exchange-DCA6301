// Unit tests for the AI Tutor service's pure helpers (task 026, step 6). The DB flow is in
// test/tutor.http.test.js.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHistory,
  messageXp,
  parseId,
  parseMessage,
  parsePage,
  shapeMessage,
  shapeScenario,
  shapeSession,
  shouldSummarize,
  TutorError,
} from '../src/Service/tutorService.js';

describe('shouldSummarize (G11, D6)', () => {
  it('asks for a summary once the stored messages fill the 12-turn window', () => {
    assert.equal(shouldSummarize(11), false);
    assert.equal(shouldSummarize(12), true);
    assert.equal(shouldSummarize(40), true);
  });
});

describe('buildHistory', () => {
  it('keeps the last 12 messages, oldest first, with only role and content', () => {
    const messages = Array.from({ length: 15 }, (_, i) => ({ id: i, role: i % 2 ? 'user' : 'assistant', content: `m${i}`, tokenCount: 5 }));
    const history = buildHistory(messages);
    assert.equal(history.length, 12);
    assert.deepEqual(history[0], { role: 'user', content: 'm3' });
    assert.deepEqual(history.at(-1), { role: 'assistant', content: 'm14' });
  });
});

describe('messageXp (Behavior 5)', () => {
  const config = { tutorXpPerMessage: 2, tutorDailyXpCap: 100 };
  it('gives 2 XP until the daily cap, then what is left, then 0', () => {
    assert.equal(messageXp(0, config), 2);
    assert.equal(messageXp(undefined, config), 2);
    assert.equal(messageXp(99, config), 1);
    assert.equal(messageXp(100, config), 0);
    assert.equal(messageXp(150, config), 0);
  });
});

describe('request parsing', () => {
  it('parseId accepts only positive whole numbers', () => {
    assert.equal(parseId('12'), 12);
    for (const bad of ['0', '-1', '1.5', 'abc', '12abc', '', undefined, ' 3']) assert.equal(parseId(bad), null, String(bad));
  });

  it('parsePage defaults to 20 and caps at 50', () => {
    assert.deepEqual(parsePage({}), { limit: 20, before: null });
    assert.deepEqual(parsePage({ limit: '200', before: '9' }), { limit: 50, before: 9 });
    assert.deepEqual(parsePage({ limit: 'x', before: '-2' }), { limit: 20, before: null });
  });

  it('trims content and reports every problem as VALIDATION_ERROR', () => {
    assert.deepEqual(parseMessage({ content: '  안녕  ', inputMode: 'text' }), { content: '안녕', inputMode: 'text' });
    assert.throws(() => parseMessage({ content: 'hi', inputMode: 'text', speechDurationMs: 5 }), (err) => {
      assert.ok(err instanceof TutorError);
      assert.equal(err.status, 400);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.equal(err.extra.details[0].path, 'speechDurationMs');
      return true;
    });
  });
});

describe('response shapes (D11)', () => {
  const sessionRow = {
    id: 5, userId: 77, scenarioId: 3, targetLanguage: 'Korean', proficiencyLevel: 'Beginner', status: 'active',
    messageCount: 2, xpEarned: 4, summary: null, contextSummary: 'secret notes', saveHistory: 1, voiceEnabled: 0,
    startedAt: new Date('2026-11-03T10:00:00Z'), endedAt: null,
  };

  it('shapeSession leaves out userId, scenarioId and contextSummary', () => {
    const shaped = shapeSession(sessionRow, { id: 3, slug: 'cafe-order-ko', title_en: 'Ordering at a café', title_ko: '카페에서 주문하기', systemPrompt: 'ROLE' });
    assert.deepEqual(shaped, {
      id: 5,
      scenario: { id: 3, slug: 'cafe-order-ko', titleEn: 'Ordering at a café', titleKo: '카페에서 주문하기' },
      targetLanguage: 'Korean',
      proficiencyLevel: 'Beginner',
      status: 'active',
      messageCount: 2,
      xpEarned: 4,
      saveHistory: true,
      voiceEnabled: false,
      summary: null,
      startedAt: '2026-11-03T10:00:00.000Z',
      endedAt: null,
    });
  });

  it('shapeSession parses a stored JSON recap', () => {
    assert.deepEqual(shapeSession({ ...sessionRow, summary: '{"version":1,"tips":["a"]}' }).summary, { version: 1, tips: ['a'] });
    assert.equal(shapeSession({ ...sessionRow, summary: 'not json' }).summary, null);
  });

  it('shapeMessage leaves out tokenCount and always returns a feedback array', () => {
    const shaped = shapeMessage({ id: 1, sessionId: 5, role: 'assistant', inputMode: null, content: 'Hi', correctedText: null, feedback: null, tokenCount: 99, createdAt: new Date('2026-11-03T10:00:00Z') });
    assert.deepEqual(shaped, { id: 1, role: 'assistant', inputMode: null, content: 'Hi', correctedText: null, feedback: [], createdAt: '2026-11-03T10:00:00.000Z' });
    assert.deepEqual(shapeMessage({ ...shaped, feedback: '[{"type":"grammar"}]' }).feedback, [{ type: 'grammar' }]);
  });

  it('shapeScenario never includes systemPrompt', () => {
    const shaped = shapeScenario({ id: 1, slug: 's', title_en: 'T', title_ko: '티', description_en: 'D', description_ko: '디', targetLanguage: 'Korean', difficulty: 'Beginner', systemPrompt: 'ROLE', isActive: 1 });
    assert.deepEqual(Object.keys(shaped).sort(), ['descriptionEn', 'descriptionKo', 'difficulty', 'id', 'slug', 'targetLanguage', 'titleEn', 'titleKo']);
  });
});
