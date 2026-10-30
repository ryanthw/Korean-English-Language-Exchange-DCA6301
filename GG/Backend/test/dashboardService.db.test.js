// DB tests for getProfileSummary (task 009, step 1). Run only when DB_HOST is set.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('getProfileSummary', { skip: !hasDb && 'DB_HOST not set' }, () => {
  let db;
  let getProfileSummary;
  const created = [];
  let complete;
  let noProfile;

  const createUser = async (firstName, fields = {}) => {
    const user = await db.UserAccount.create({ email: `test+${crypto.randomUUID()}@example.com`, firstName, lastName: 'Profile', ...fields });
    created.push(user.id);
    return user;
  };

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    ({ getProfileSummary } = await import('../src/Service/dashboardService.js'));
    complete = await createUser('Minji', { profileImage: '/uploads/minji.png' });
    await db.sequelize.query(
      `INSERT INTO UserProfile (id, native_language, target_language, target_language_proficiency, age, gender, profession, createdAt, updatedAt)
       VALUES (?, 'Korean', 'English', 'Intermediate', 29, 'Female', 'Student', NOW(), NOW())`,
      { replacements: [complete.id] }
    );
    noProfile = await createUser('New');
  });

  after(async () => {
    if (!db) return;
    if (created.length) {
      await db.sequelize.query('DELETE FROM UserProfile WHERE id IN (?)', { replacements: [created] });
      await db.UserAccount.destroy({ where: { id: created } });
    }
    await db.sequelize.close().catch(() => {});
  });

  test('a complete profile: the contract fields only, nothing private', async () => {
    assert.deepEqual(await getProfileSummary(complete.id), {
      firstName: 'Minji', photo: '/uploads/minji.png', nativeLanguage: 'Korean',
      targetLanguage: 'English', proficiency: 'Intermediate', profileComplete: true,
    });
  });

  test('no UserProfile row → incomplete', async () => {
    assert.deepEqual(await getProfileSummary(noProfile.id), {
      firstName: 'New', photo: null, nativeLanguage: null, targetLanguage: null, proficiency: null, profileComplete: false,
    });
  });

  test('an unknown user gives the empty shape, never an error', async () => {
    assert.deepEqual(await getProfileSummary(2147483000), {
      firstName: '', photo: null, nativeLanguage: null, targetLanguage: null, proficiency: null, profileComplete: false,
    });
  });
});
