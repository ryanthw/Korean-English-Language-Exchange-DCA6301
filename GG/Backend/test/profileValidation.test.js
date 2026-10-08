import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProfileCustomizationFields,
  normalizeCommitmentLevel,
  getProfileCustomizationOptions,
} from '../src/Service/profileValidation.js';

const cfg = getProfileCustomizationOptions();
const validGoal = cfg.learningGoals[0];
const validStyle = cfg.communicationStyles[0];

test('accepts a complete, valid profile on create', () => {
  const r = validateProfileCustomizationFields(
    { learning_goal: validGoal, communication_style: validStyle, commitment_level: 3 },
    { requireAll: true }
  );
  assert.deepEqual(r, { ok: true, errors: [] });
});

test('requires all three fields on create', () => {
  const r = validateProfileCustomizationFields({}, { requireAll: true });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
});

test('treats empty fields as omitted on update', () => {
  const r = validateProfileCustomizationFields({ learning_goal: '', communication_style: '' });
  assert.equal(r.ok, true);
});

test('rejects values outside the configured lists', () => {
  const r = validateProfileCustomizationFields({ learning_goal: 'Not a goal', communication_style: 'Shouting' });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 2);
});

test('rejects out-of-range and non-integer commitment levels', () => {
  assert.equal(validateProfileCustomizationFields({ commitment_level: cfg.commitmentLevel.max + 1 }).ok, false);
  assert.equal(validateProfileCustomizationFields({ commitment_level: 'abc' }).ok, false);
});

test('normalizeCommitmentLevel falls back to the configured default', () => {
  assert.equal(normalizeCommitmentLevel(undefined), cfg.commitmentLevel.default);
  assert.equal(normalizeCommitmentLevel('', 2), 2);
});
