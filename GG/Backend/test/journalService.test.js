// Unit tests for the Writing Journal service's pure helpers (task 062, D6KELE-101). No database.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  journalDateFor,
  readJournalDailyXp,
  DEFAULT_JOURNAL_DAILY_XP,
  previewOf,
  toEntryDto,
  toSummary,
  PREVIEW_CHARS,
} from '../src/Service/journalService.js';

const INTERNAL_KEYS = ['userId', 'checkedContent', 'tokenCount', 'model', 'xpAwarded', 'createdAt', 'updatedAt'];

const row = (overrides = {}) => ({
  id: 7,
  userId: 42,
  entryDate: '2026-12-02',
  targetLanguage: 'Korean',
  content: '오늘 카페에 갔어요.',
  checkedContent: null,
  correctedText: null,
  feedback: null,
  overallComment: null,
  checkCount: 0,
  checkedAt: null,
  xpAwarded: false,
  tokenCount: 321,
  model: 'gemini-3.5-flash-lite',
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const ITEM = { type: 'grammar', original: '가고 싶다요', suggestion: '가고 싶어요', note: 'Polite ending.' };

describe('journalDateFor', () => {
  const at = new Date('2026-12-02T15:30:00Z'); // 00:30 on Dec 3 in Seoul, 10:30 on Dec 2 in New York

  it('uses the profile time zone', () => {
    assert.equal(journalDateFor('Asia/Seoul', at), '2026-12-03');
    assert.equal(journalDateFor('America/New_York', at), '2026-12-02');
  });

  it('treats an unset or invalid zone as UTC', () => {
    for (const zone of [null, undefined, '', 'Not/AZone']) {
      assert.equal(journalDateFor(zone, new Date('2026-12-02T23:59:59Z')), '2026-12-02', String(zone));
    }
  });

  it('changes date exactly at local midnight', () => {
    assert.equal(journalDateFor('Asia/Seoul', new Date('2026-12-02T14:59:59Z')), '2026-12-02');
    assert.equal(journalDateFor('Asia/Seoul', new Date('2026-12-02T15:00:00Z')), '2026-12-03');
  });
});

describe('toEntryDto', () => {
  it('never returns internal fields', () => {
    const dto = toEntryDto(row(), '2026-12-02');
    for (const key of INTERNAL_KEYS) assert.ok(!(key in dto), key);
    assert.deepEqual(Object.keys(dto).sort(), [
      'checkCount', 'checkedAt', 'content', 'correctedText', 'editable', 'entryDate', 'feedback',
      'feedbackStale', 'id', 'overallComment', 'targetLanguage',
    ]);
  });

  it('an unchecked entry: empty feedback, not stale', () => {
    const dto = toEntryDto(row(), '2026-12-02');
    assert.deepEqual(dto.feedback, []);
    assert.equal(dto.feedbackStale, false);
    assert.equal(dto.checkedAt, null);
    assert.equal(dto.checkCount, 0);
  });

  it('a checked entry is stale only when the content changed since the check', () => {
    const checked = { checkedContent: '오늘 카페에 갔어요.', checkedAt: new Date('2026-12-02T10:00:00Z'), checkCount: 1 };
    assert.equal(toEntryDto(row(checked), '2026-12-02').feedbackStale, false);
    assert.equal(toEntryDto(row({ ...checked, content: '오늘 카페에 갔어요. 맛있었어요.' }), '2026-12-02').feedbackStale, true);
    assert.equal(toEntryDto(row(checked), '2026-12-02').checkedAt, '2026-12-02T10:00:00.000Z');
  });

  it('is editable only on its own date', () => {
    assert.equal(toEntryDto(row(), '2026-12-02').editable, true);
    assert.equal(toEntryDto(row(), '2026-12-03').editable, false);
  });

  it('parses feedback stored as a JSON string or an array, and ignores junk', () => {
    assert.deepEqual(toEntryDto(row({ feedback: JSON.stringify([ITEM]) }), '2026-12-02').feedback, [ITEM]);
    assert.deepEqual(toEntryDto(row({ feedback: [ITEM] }), '2026-12-02').feedback, [ITEM]);
    assert.deepEqual(toEntryDto(row({ feedback: 'not json' }), '2026-12-02').feedback, []);
    assert.deepEqual(toEntryDto(row({ feedback: { not: 'a list' } }), '2026-12-02').feedback, []);
  });
});

describe('toSummary and previewOf', () => {
  it(`previews at most ${PREVIEW_CHARS} characters, counting code points`, () => {
    assert.equal(previewOf('짧은 글'), '짧은 글');
    const long = '가'.repeat(PREVIEW_CHARS + 30);
    assert.equal(previewOf(long), '가'.repeat(PREVIEW_CHARS));
    const emoji = '😀'.repeat(PREVIEW_CHARS + 1);
    assert.equal(Array.from(previewOf(emoji)).length, PREVIEW_CHARS);
    assert.ok(!previewOf(emoji).endsWith('\ud83d'), 'no half surrogate pair');
  });

  it('summarizes: checked flag and correction count, no internal fields', () => {
    const unchecked = toSummary(row());
    assert.deepEqual(unchecked, { id: 7, entryDate: '2026-12-02', preview: '오늘 카페에 갔어요.', checked: false, correctionCount: 0 });
    const checked = toSummary(row({ checkedAt: new Date(), feedback: JSON.stringify([ITEM, ITEM]) }));
    assert.equal(checked.checked, true);
    assert.equal(checked.correctionCount, 2);
  });
});

describe('readJournalDailyXp (task 063)', () => {
  it('defaults to 10', () => {
    assert.equal(DEFAULT_JOURNAL_DAILY_XP, 10);
    assert.equal(readJournalDailyXp({}), 10);
    assert.equal(readJournalDailyXp(undefined), 10);
  });

  it('accepts a whole number ≥ 0, including 0', () => {
    assert.equal(readJournalDailyXp({ JOURNAL_DAILY_XP: '25' }), 25);
    assert.equal(readJournalDailyXp({ JOURNAL_DAILY_XP: '0' }), 0);
  });

  it('falls back to the default for invalid values', () => {
    for (const value of ['', '  ', '-5', '2.5', 'lots', 'NaN', 'Infinity']) {
      assert.equal(readJournalDailyXp({ JOURNAL_DAILY_XP: value }), 10, value);
    }
  });
});
