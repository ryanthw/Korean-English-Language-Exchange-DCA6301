import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateProfileCustomizationFields,
  normalizeCommitmentLevel,
  getProfileCustomizationOptions,
  validatePreferredPartnerGender,
  normalizePreferredPartnerGender,
  NO_PARTNER_GENDER_PREFERENCE,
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

// preferred_partner_gender (task 027)

test('the config lists the gender options', () => {
  assert.deepEqual(cfg.genderOptions, ['Male', 'Female', 'Other']);
});

test('accepts every configured gender option and the no-preference forms', () => {
  for (const v of cfg.genderOptions) assert.equal(validatePreferredPartnerGender(v).ok, true, v);
  for (const v of [undefined, null, '', '  ', NO_PARTNER_GENDER_PREFERENCE, ` ${cfg.genderOptions[1]} `]) {
    assert.equal(validatePreferredPartnerGender(v).ok, true, String(v));
  }
});

test('rejects unknown values, wrong case and non-strings', () => {
  for (const v of ['Robot', 'female', 'no preference', 5, true, ['Female'], { v: 'Female' }]) {
    const r = validatePreferredPartnerGender(v);
    assert.equal(r.ok, false, JSON.stringify(v));
    assert.deepEqual(r.errors, ['preferred_partner_gender must be one of the allowed values']);
  }
});

test('normalizePreferredPartnerGender: no preference is stored as NULL', () => {
  for (const v of [null, '', '  ', NO_PARTNER_GENDER_PREFERENCE]) {
    assert.equal(normalizePreferredPartnerGender(v, 'Female'), null, String(v));
  }
});

test('normalizePreferredPartnerGender: omitted is NULL on create and keeps the value on update', () => {
  assert.equal(normalizePreferredPartnerGender(undefined), null);
  assert.equal(normalizePreferredPartnerGender(undefined, null), null);
  assert.equal(normalizePreferredPartnerGender(undefined, 'Male'), 'Male');
});

test('normalizePreferredPartnerGender: a valid value is trimmed', () => {
  assert.equal(normalizePreferredPartnerGender(' Other ', 'Male'), 'Other');
});
