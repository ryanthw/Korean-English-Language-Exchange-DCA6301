// DB test for migration 28 (D6KELE-53 bug 1): after `npm run migrate`, the Interest catalog holds
// every profile UI label, so the client can resolve ids without calling the admin-only POST /interests.
// Runs only when DB_HOST is set (CI, or a local Docker DB after `npm run migrate`). Read-only.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PROFILE_INTEREST_LABELS } = require('../src/migrations/28seed-ProfileInterests.cjs');

const hasDb = Boolean(process.env.DB_HOST);

describe('Interest catalog after migration 28', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
  });

  after(async () => {
    if (db) await db.sequelize.close();
  });

  test('every profile label exists with the exact spelling the client looks up', async () => {
    const rows = await db.Interest.findAll({
      where: { interest_name: PROFILE_INTEREST_LABELS },
      attributes: ['interest_name'],
      raw: true,
    });
    // The column is case-insensitive, so compare in JS: the client's lookup is case-sensitive.
    const names = new Set(rows.map((r) => r.interest_name));
    const missing = PROFILE_INTEREST_LABELS.filter((label) => !names.has(label));
    assert.deepEqual(missing, []);
  });
});
