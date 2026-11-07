import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRIVATE_PROFILE_FIELDS, withoutPrivateFields, forViewer } from '../src/Service/profilePrivacy.js';

const row = () => ({ id: 7, native_language: 'Korean', gender: 'Other', preferred_partner_gender: 'Female' });

/** Looks like a Sequelize instance: fields under dataValues, toJSON returns a plain copy. */
const instance = (values) => ({ dataValues: values, toJSON: () => ({ ...values, Interests: [{ id: 1 }] }) });

test('preferred_partner_gender is private', () => {
  assert.deepEqual([...PRIVATE_PROFILE_FIELDS], ['preferred_partner_gender']);
});

test('withoutPrivateFields drops the private field and keeps the rest, without mutating the input', () => {
  const input = row();
  assert.deepEqual(withoutPrivateFields(input), { id: 7, native_language: 'Korean', gender: 'Other' });
  assert.equal(input.preferred_partner_gender, 'Female');
});

test('withoutPrivateFields works on Sequelize instances and keeps associations', () => {
  const out = withoutPrivateFields(instance(row()));
  assert.equal('preferred_partner_gender' in out, false);
  assert.deepEqual(out.Interests, [{ id: 1 }]);
});

test('withoutPrivateFields passes non-rows through', () => {
  assert.equal(withoutPrivateFields(null), null);
  assert.equal(withoutPrivateFields(undefined), undefined);
  assert.deepEqual(withoutPrivateFields([]), []);
  assert.equal(withoutPrivateFields('User not found !'), 'User not found !');
});

test('forViewer: the owner sees the field (string or number ids)', () => {
  const input = row();
  assert.equal(forViewer(input, 7), input);
  assert.equal(forViewer(input, '7'), input);
  assert.equal(forViewer(instance(row()), 7).dataValues.preferred_partner_gender, 'Female');
});

test('forViewer: anyone else, or no viewer, does not', () => {
  assert.equal('preferred_partner_gender' in forViewer(row(), 8), false);
  assert.equal('preferred_partner_gender' in forViewer(row(), undefined), false);
  assert.equal('preferred_partner_gender' in forViewer(instance(row()), 8), false);
});
