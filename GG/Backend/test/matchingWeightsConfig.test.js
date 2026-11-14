// The live weights come from config/profile-matching.json (task 042, PR #34 review). The file's
// values equal DEFAULT_WEIGHTS, so comparing them can't tell "read the file" from "ignored it".
// Instead this changes the loaded config before matchingService is first imported (its own
// process under node --test) and checks the change reaches MATCHING_WEIGHTS and scorePair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getProfileCustomizationOptions } from '../src/Service/profileValidation.js';

test('MATCHING_WEIGHTS and scorePair use the weights in profile-matching.json', async () => {
  const config = getProfileCustomizationOptions();
  const original = config.weights;
  config.weights = { ...original, languageSwap: 77, learningGoal: 3 };
  try {
    const { MATCHING_WEIGHTS, DEFAULT_WEIGHTS, scorePair } = await import('../src/Service/matchingService.js');
    assert.equal(MATCHING_WEIGHTS.languageSwap, 77);
    assert.equal(MATCHING_WEIGHTS.learningGoal, 3);
    assert.notEqual(DEFAULT_WEIGHTS.languageSwap, 77);

    // A swap with nothing else in common: 77 of the configured maximum, not 50 of the default.
    const viewer = { native_language: 'Korean', target_language: 'English' };
    const swap = { native_language: 'English', target_language: 'Korean' };
    const w = MATCHING_WEIGHTS;
    const max = w.languageSwap + w.interestCap + w.learningGoal + w.communicationStyle + w.commitmentMax + w.mbti + w.zodiac;
    assert.equal(scorePair(viewer, swap).score, Math.round((100 * 77) / max));
  } finally {
    config.weights = original;
  }
});
