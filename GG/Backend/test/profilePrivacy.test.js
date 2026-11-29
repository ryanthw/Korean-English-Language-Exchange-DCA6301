import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_PROFILE_FIELDS, PUBLIC_ACCOUNT_FIELDS, publicProfile, publicAccount, forViewer, isHidden } from '../src/Service/profilePrivacy.js';

const row = () => ({
  id: 7,
  native_language: 'Korean',
  target_language: 'English',
  target_language_proficiency: 'Beginner',
  bio: 'Hi',
  age: 25,
  gender: 'Other',
  profession: 'Student',
  mbti: 'INFP',
  zodiac: 'Leo',
  default_time_zone: 'Asia/Seoul',
  rating: 4,
  learning_goal: 'Travel',
  communication_style: 'Casual',
  commitment_level: 3,
  preferred_partner_gender: 'Female',
  visibility: 'Show',
  friends_list: '[1,2]',
  some_future_column: 'secret',
});

/** Looks like a Sequelize instance: fields under dataValues, toJSON returns a plain copy. */
const instance = (values) => ({ dataValues: values, toJSON: () => ({ ...values, Interests: [{ id: 1 }] }) });

test('the public fields are the security.md list plus the v5 Discover fields', () => {
  assert.deepEqual([...PUBLIC_PROFILE_FIELDS].sort(), [
    'age', 'bio', 'gender', 'id', 'mbti', 'native_language', 'profession',
    'target_language', 'target_language_proficiency', 'zodiac',
  ]);
});

test('publicProfile keeps only allow-listed fields (new columns are private by default), without mutating the input', () => {
  const input = row();
  const out = publicProfile(input);
  assert.deepEqual(Object.keys(out).sort(), [...PUBLIC_PROFILE_FIELDS].sort());
  assert.equal('some_future_column' in out, false);
  assert.equal(input.some_future_column, 'secret');
});

test('publicProfile works on Sequelize instances and drops associations', () => {
  const out = publicProfile(instance(row()));
  assert.equal(out.native_language, 'Korean');
  assert.equal('Interests' in out, false);
  assert.equal('learning_goal' in out, false);
});

test('publicProfile passes non-rows through', () => {
  assert.equal(publicProfile(null), null);
  assert.equal(publicProfile(undefined), undefined);
  assert.deepEqual(publicProfile([]), []);
  assert.equal(publicProfile('User not found !'), 'User not found !');
});

test('forViewer: the owner sees the whole row (string or number ids)', () => {
  const input = row();
  assert.equal(forViewer(input, 7), input);
  assert.equal(forViewer(input, '7'), input);
  assert.equal(forViewer(instance(row()), 7).dataValues.preferred_partner_gender, 'Female');
});

test('forViewer: anyone else, or no viewer, gets the public fields only', () => {
  for (const viewer of [8, undefined, null]) {
    assert.deepEqual(Object.keys(forViewer(row(), viewer)).sort(), [...PUBLIC_PROFILE_FIELDS].sort());
  }
  assert.equal('preferred_partner_gender' in forViewer(instance(row()), 8), false);
});

test('isHidden: only Show, NULL or blank visibility is readable by others', () => {
  assert.equal(isHidden({ visibility: 'Hide' }), true);
  assert.equal(isHidden({ visibility: 'hide' }), true);
  assert.equal(isHidden({ visibility: 'Show' }), false);
  assert.equal(isHidden({ visibility: null }), false);
  assert.equal(isHidden({ visibility: '' }), false);
  assert.equal(isHidden({}), false);
  assert.equal(isHidden(instance({ visibility: 'Hide' })), true);
});

// useraccount rows (task 077, D6KELE-77)
const accountRow = () => ({
  id: 7,
  email: 'someone@example.test',
  password: '$2a$10$hash',
  firstName: 'Min',
  lastName: 'Kim',
  loggedIn: true,
  xp: 120,
  level: 3,
  gameStats: '{"wins":2}',
  profileImage: '/uploads/7.png',
  createdAt: '2026-11-01T00:00:00.000Z',
  some_future_column: 'secret',
});

test('the public account fields are id, names and the profile image (never email)', () => {
  assert.deepEqual([...PUBLIC_ACCOUNT_FIELDS].sort(), ['firstName', 'id', 'lastName', 'profileImage']);
  assert.equal(PUBLIC_ACCOUNT_FIELDS.includes('email'), false);
});

test('publicAccount keeps only allow-listed fields, without mutating the input', () => {
  const input = accountRow();
  const out = publicAccount(input);
  assert.deepEqual(out, { id: 7, firstName: 'Min', lastName: 'Kim', profileImage: '/uploads/7.png' });
  assert.equal(input.email, 'someone@example.test');
});

test('publicAccount works on Sequelize instances and leaves out absent fields', () => {
  const values = { id: 7, email: 'someone@example.test', firstName: 'Min' };
  assert.deepEqual(publicAccount(instance(values)), { id: 7, firstName: 'Min' });
});

test('publicAccount passes non-rows through', () => {
  assert.equal(publicAccount(null), null);
  assert.equal(publicAccount(undefined), undefined);
  assert.deepEqual(publicAccount([]), []);
});
