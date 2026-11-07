// Legacy GET /api/findMatch (matchingService.checkFriends) returns other users' profile rows.
// The models are stubbed, so no database is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import db from '../src/models/index.js';
import matchingService from '../src/Service/matchingService.js';

test('checkFriends never returns another user\'s preferred_partner_gender', async (t) => {
  // Six candidates: the legacy top-5 slicing needs more than five rows.
  const candidates = [1, 2, 3, 4, 5, 6].map((id) => ({
    id,
    age: 20 + id, // the legacy score uses age; without it every score is NaN
    dataValues: { id, native_language: 'English', preferred_partner_gender: 'Female' },
    Interests: [],
  }));
  t.mock.method(db.UserProfile, 'findAll', async () => candidates);
  t.mock.method(db.UserProfile, 'findOne', async () => ({ id: 99, age: 25, Interests: [] }));
  t.mock.method(db.UserAccount, 'findOne', async ({ where }) => ({ firstName: `First${where.id}`, lastName: 'Last' }));

  const matches = await matchingService.checkFriends('Korean', 'English', 99);
  assert.ok(matches.length > 0);
  for (const [, profile] of matches) {
    assert.equal(profile.native_language, 'English');
    assert.equal('preferred_partner_gender' in profile, false);
  }
});
