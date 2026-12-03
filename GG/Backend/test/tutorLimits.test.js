// Unit tests for the per-user daily AI limits (task 026, step 5). The DB path is covered by
// test/tutor.http.test.js (51st message → 429).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isWithinLimit, readAiLimits } from '../src/Service/tutorLimits.js';

describe('readAiLimits', () => {
  it('defaults to 50 tutor messages and 20 other calls (api.md)', () => {
    assert.deepEqual(readAiLimits({}), { tutor: 50, other: 20, journal: 3 });
  });

  it('reads AI_DAILY_TUTOR_MESSAGES and AI_DAILY_OTHER_CALLS', () => {
    assert.deepEqual(
      readAiLimits({ AI_DAILY_TUTOR_MESSAGES: '30', AI_DAILY_OTHER_CALLS: '10', AI_DAILY_JOURNAL_CHECKS: '5' }),
      { tutor: 30, other: 10, journal: 5 },
    );
  });

  it('ignores invalid values', () => {
    assert.deepEqual(readAiLimits({ AI_DAILY_TUTOR_MESSAGES: '0', AI_DAILY_OTHER_CALLS: 'lots' }), { tutor: 50, other: 20, journal: 3 });
    assert.deepEqual(readAiLimits({ AI_DAILY_TUTOR_MESSAGES: '-5', AI_DAILY_OTHER_CALLS: '2.5' }), { tutor: 50, other: 20, journal: 3 });
  });
});

describe('isWithinLimit', () => {
  const limits = { tutor: 50, other: 20, journal: 3 };

  it('allows a user with no row today', () => {
    assert.equal(isWithinLimit(null, 'tutor', limits), true);
    assert.equal(isWithinLimit(undefined, 'other', limits), true);
  });

  it('allows the 50th message and blocks the 51st', () => {
    assert.equal(isWithinLimit({ tutorMessages: 49 }, 'tutor', limits), true);
    assert.equal(isWithinLimit({ tutorMessages: 50 }, 'tutor', limits), false);
    assert.equal(isWithinLimit({ tutorMessages: 70 }, 'tutor', limits), false);
  });

  it('counts each kind separately', () => {
    assert.equal(isWithinLimit({ tutorMessages: 50, aiOtherCalls: 0 }, 'other', limits), true);
    assert.equal(isWithinLimit({ tutorMessages: 0, aiOtherCalls: 20 }, 'other', limits), false);
    assert.equal(isWithinLimit({ tutorMessages: 0, aiOtherCalls: 20 }, 'tutor', limits), true);
  });

  it('rejects an unknown kind', () => {
    assert.throws(() => isWithinLimit({}, 'assistant', limits), TypeError);
  });
});
