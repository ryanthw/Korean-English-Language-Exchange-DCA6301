// Unit tests for the AI Tutor service's pure helpers (task 026, step 6). The DB flow is in
// test/tutor.http.test.js.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHistory,
  buildRecap,
  buildVocabularyUpsert,
  cleanUsedTerms,
  cleanVocabulary,
  countCorrections,
  feedbackItemsOf,
  FIXED_TIPS,
  fixedTip,
  messageXp,
  parseId,
  parseMasteredFilter,
  parseMessage,
  parsePage,
  sessionBonusXp,
  shapeMessage,
  shapeScenario,
  shapeSession,
  shapeVocabulary,
  shouldSummarize,
  wasUsedIn,
  TutorError,
} from '../src/Service/tutorService.js';

describe('sessionBonusXp (Behavior 5, task 031 AC3)', () => {
  const config = { tutorSessionBonusXp: 10, tutorSessionBonusMinMessages: 5, tutorDailyXpCap: 100 };
  it('gives 10 XP from 5 messages, trimmed by what is left of the daily cap', () => {
    assert.equal(sessionBonusXp(4, 0, config), 0);
    assert.equal(sessionBonusXp(5, 0, config), 10);
    assert.equal(sessionBonusXp(5, undefined, config), 10);
    assert.equal(sessionBonusXp(30, 90, config), 10);
    assert.equal(sessionBonusXp(5, 97, config), 3);
    assert.equal(sessionBonusXp(5, 100, config), 0);
    assert.equal(sessionBonusXp(5, 140, config), 0);
  });
});

describe('cleanVocabulary (task 031 D3)', () => {
  it('trims, normalizes to NFC and keeps only term and translation', () => {
    assert.deepEqual(cleanVocabulary([{ term: '  잔 ', translation: ' cup ', extra: 1 }]), [{ term: '잔', translation: 'cup' }]);
    const decomposed = '사이즈'.normalize('NFD');
    assert.notEqual(decomposed, '사이즈');
    assert.deepEqual(cleanVocabulary([{ term: decomposed, translation: 'size' }]), [{ term: '사이즈', translation: 'size' }]);
  });

  it('drops blank and over-long items, and keeps ones exactly at the limit', () => {
    assert.deepEqual(cleanVocabulary([
      { term: '   ', translation: 'blank term' },
      { term: 'blank translation', translation: '  ' },
      { term: 'x'.repeat(101), translation: 'long term' },
      { term: 'long translation', translation: 'y'.repeat(256) },
      null,
      { term: 7, translation: 'not text' },
    ]), []);
    assert.equal(cleanVocabulary([{ term: 'x'.repeat(100), translation: 'y'.repeat(255) }]).length, 1);
    assert.equal(cleanVocabulary([{ term: '단'.repeat(100), translation: '뜻'.repeat(255) }]).length, 1);
  });

  it('counts characters like MySQL, not UTF-16 units', () => {
    assert.equal(cleanVocabulary([{ term: '😀'.repeat(100), translation: 'emoji' }]).length, 1);
    assert.equal(cleanVocabulary([{ term: '😀'.repeat(101), translation: 'emoji' }]).length, 0);
  });

  it('removes repeats that differ only by case, keeping the order and the first spelling', () => {
    assert.deepEqual(
      cleanVocabulary([{ term: 'Oat milk', translation: '귀리 우유' }, { term: 'receipt', translation: '영수증' }, { term: 'oat MILK', translation: '다른 뜻' }]),
      [{ term: 'Oat milk', translation: '귀리 우유' }, { term: 'receipt', translation: '영수증' }],
    );
  });

  it('accepts a missing list', () => {
    assert.deepEqual(cleanVocabulary(undefined), []);
    assert.deepEqual(cleanUsedTerms(undefined), []);
  });
});

describe('cleanUsedTerms', () => {
  it('trims, normalizes, removes repeats and drops unusable values', () => {
    assert.deepEqual(cleanUsedTerms([' 잔 ', '잔', '', '  ', 5, 'x'.repeat(101), 'Cup', 'cup']), ['잔', 'Cup']);
  });
});

describe('buildVocabularyUpsert', () => {
  const at = new Date('2026-11-08T10:00:00Z');
  const { sql, bind, replacements } = buildVocabularyUpsert({ userId: 1, sessionId: 2, language: 'Korean', term: '잔', translation: 'cup', at });

  it('starts a new term at timesSeen = 1 with its first session', () => {
    assert.match(sql, /VALUES \(\$userId, \$sessionId, \$term, \$translation, \$language, 1, 0, \$at, \$at, \$at\)/);
    assert.deepEqual(bind, { userId: 1, sessionId: 2, term: '잔', translation: 'cup', language: 'Korean', at });
  });

  it('passes the time as a bind value, not a replacement (UTC whatever the server zone, D6KELE-78)', () => {
    assert.equal(replacements, undefined);
    assert.doesNotMatch(sql, /\?/);
    assert.ok(bind.at instanceof Date);
    for (const name of sql.match(/\$\w+/g)) assert.ok(name.slice(1) in bind, `${name} has a bind value`);
  });

  it('on a repeat changes only timesSeen, lastSeenAt and updatedAt', () => {
    const update = sql.split('ON DUPLICATE KEY UPDATE')[1];
    assert.match(update, /timesSeen = timesSeen \+ 1/);
    for (const kept of ['sessionId', 'translation', 'mastered', 'term']) assert.ok(!new RegExp(`\\b${kept}\\b`).test(update), `${kept} must not change`);
  });
});

describe('vocabulary response and filter', () => {
  it('shapeVocabulary returns exactly the api.md fields', () => {
    assert.deepEqual(
      shapeVocabulary({ id: 9, userId: 1, sessionId: 2, term: '잔', translation: 'cup', language: 'Korean', timesSeen: 2, mastered: 1, lastSeenAt: new Date('2026-11-08T10:00:00Z'), createdAt: new Date() }),
      { term: '잔', translation: 'cup', language: 'Korean', timesSeen: 2, mastered: true, lastSeenAt: '2026-11-08T10:00:00.000Z' },
    );
  });

  it('parseMasteredFilter accepts only true and false', () => {
    assert.equal(parseMasteredFilter('true'), true);
    assert.equal(parseMasteredFilter('false'), false);
    for (const other of [undefined, '', 'TRUE', '1', 'maybe', ['true', 'false']]) assert.equal(parseMasteredFilter(other), null, String(other));
  });
});

describe('buildRecap (tutor-scenarios.md 5.1–5.2)', () => {
  const session = { targetLanguage: 'Korean', proficiencyLevel: 'Beginner', messageCount: 12, startedAt: new Date('2026-11-08T10:00:00Z'), contextSummary: 'secret notes', userId: 77 };
  const base = {
    session,
    scenario: { id: 3, slug: 'cafe-order-ko', title_en: 'Ordering at a café', title_ko: '카페에서 주문하기', systemPrompt: 'ROLE' },
    xpEarned: 34,
    bonusXp: 10,
    endedAt: new Date('2026-11-08T10:14:20Z'),
    feedbackItems: [{ type: 'grammar' }, { type: 'grammar' }, { type: 'spelling' }],
    words: [{ id: 1, userId: 77, term: '사이즈', translation: 'size', timesSeen: 2, mastered: 1 }],
    language: 'English',
  };
  const ai = { commonMistakes: [{ type: 'grammar', pattern: 'Counters', example: { original: '하나 잔', suggestion: '한 잔' }, note: 'Use 한.' }], tips: ['Practice counters.'], tokenCount: 50, model: 'fake' };

  it('matches the section 5.2 format exactly, with no internal fields', () => {
    assert.deepEqual(buildRecap({ ...base, ai }), {
      version: 1,
      scenario: { slug: 'cafe-order-ko', titleEn: 'Ordering at a café', titleKo: '카페에서 주문하기' },
      targetLanguage: 'Korean',
      proficiencyLevel: 'Beginner',
      stats: { learnerMessages: 12, durationMinutes: 14, xpEarned: 34, bonusXp: 10, corrections: { grammar: 2, vocabulary: 0, spelling: 1 } },
      newVocabulary: [{ term: '사이즈', translation: 'size', timesSeen: 2 }],
      commonMistakes: ai.commonMistakes,
      tips: ['Practice counters.'],
    });
  });

  it('defaults bonusXp to 0 when no bonus is passed (task 072)', () => {
    const { bonusXp, ...rest } = base;
    assert.equal(bonusXp, 10);
    assert.equal(buildRecap({ ...rest, ai }).stats.bonusXp, 0);
  });

  it('has a null scenario for free conversation and at most 10 words', () => {
    const words = Array.from({ length: 12 }, (_, i) => ({ term: `w${i}`, translation: 't', timesSeen: 1 }));
    const recap = buildRecap({ ...base, scenario: null, words, ai });
    assert.equal(recap.scenario, null);
    assert.equal(recap.newVocabulary.length, 10);
    assert.equal(recap.newVocabulary[0].term, 'w0');
  });

  it('with no AI call: no mistakes and the fixed tip in the feedback language', () => {
    const english = buildRecap({ ...base, ai: null });
    assert.deepEqual(english.commonMistakes, []);
    assert.deepEqual(english.tips, [FIXED_TIPS.English]);
    assert.deepEqual(buildRecap({ ...base, ai: null, language: 'Korean' }).tips, [FIXED_TIPS.Korean]);
  });

  it('falls back to the fixed tip when the model returns no usable tips, keeping its mistakes', () => {
    for (const tips of [[], ['  ']]) {
      const recap = buildRecap({ ...base, ai: { ...ai, tips } });
      assert.deepEqual(recap.tips, [FIXED_TIPS.English]);
      assert.deepEqual(recap.commonMistakes, ai.commonMistakes);
    }
  });

  it('the fixed tip never claims there were no corrections, and other languages get English', () => {
    assert.ok(!/correction|교정|mistake|실수/i.test(Object.values(FIXED_TIPS).join(' ')));
    assert.equal(fixedTip('Spanish'), FIXED_TIPS.English);
  });
});

describe('feedback helpers', () => {
  it('feedbackItemsOf flattens stored feedback, tolerating JSON text and empty rows', () => {
    assert.deepEqual(
      feedbackItemsOf([{ feedback: [{ type: 'grammar' }] }, { feedback: null }, { feedback: '[{"type":"spelling"}]' }, { feedback: 'not json' }, { feedback: {} }]),
      [{ type: 'grammar' }, { type: 'spelling' }],
    );
  });

  it('countCorrections always has the three types and ignores unknown ones', () => {
    assert.deepEqual(countCorrections([]), { grammar: 0, vocabulary: 0, spelling: 0 });
    assert.deepEqual(countCorrections([{ type: 'vocabulary' }, { type: 'style' }]), { grammar: 0, vocabulary: 1, spelling: 0 });
  });

  it('feedbackItemsOf drops items that are not objects, so bad stored feedback cannot break /end (review R3)', () => {
    assert.deepEqual(
      feedbackItemsOf([{ feedback: [null, 'grammar', 7, ['x'], { type: 'grammar' }] }, { feedback: '[null, {"type":"spelling"}]' }]),
      [{ type: 'grammar' }, { type: 'spelling' }],
    );
  });

  it('countCorrections ignores inherited names and items that are not objects (review R3)', () => {
    const items = [{ type: 'constructor' }, { type: 'toString' }, { type: '__proto__' }, null, undefined, 'grammar', { type: 'grammar' }];
    assert.deepEqual(countCorrections(items), { grammar: 1, vocabulary: 0, spelling: 0 });
  });
});

describe('wasUsedIn (review R7b)', () => {
  it('needs the term in the learner\'s message, ignoring case and Unicode form', () => {
    assert.equal(wasUsedIn('잔', '커피 한 잔 주세요'), true);
    assert.equal(wasUsedIn('Oat Milk', 'With OAT MILK please'), true);
    assert.equal(wasUsedIn('사이즈', `큰 ${'사이즈'.normalize('NFD')}요`), true);
    assert.equal(wasUsedIn('영수증', '커피 한 잔 주세요'), false, 'a word the model reported but the learner never wrote');
    assert.equal(wasUsedIn('잔', ''), false);
    assert.equal(wasUsedIn('', '잔'), false);
    assert.equal(wasUsedIn(null, '잔'), false);
  });

  it('matches a Korean verb or adjective in dictionary form by its stem', () => {
    assert.equal(wasUsedIn('먹다', '어제 밥을 먹었어요'), true);
    assert.equal(wasUsedIn('공부하다', '한국어를 공부해요'), true);
    assert.equal(wasUsedIn('하다', '숙제를 해요'), false, 'a bare 하다 needs 하');
    assert.equal(wasUsedIn('듣다', '음악을 들어요'), false, 'irregular stems are not matched');
    assert.equal(wasUsedIn('Soda', 'Sod'), false, 'only Korean terms ending in 다');
  });
});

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
