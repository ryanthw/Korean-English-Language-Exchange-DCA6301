// DB tests for the AI Tutor tables (task 026, step 2; migration 30create-Tutor-tables).
// Runs only when DB_HOST is set (docs/development.md → Writing tests).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const hasDb = Boolean(process.env.DB_HOST);

describe('AI Tutor tables', { skip: !hasDb }, () => {
  let db;
  let user;
  let scenario;

  before(async () => {
    ({ default: db } = await import('../src/models/index.js'));
    user = await db.UserAccount.create({
      email: `test+tutor-tables-${crypto.randomUUID()}@example.com`,
      password: 'x',
      firstName: 'Test',
      lastName: 'Tutor',
    });
    scenario = await db.TutorScenario.create({
      slug: `test-${crypto.randomUUID().slice(0, 8)}`,
      title_en: 'Test',
      title_ko: '테스트',
      description_en: 'Test scenario',
      description_ko: '테스트 시나리오',
      targetLanguage: 'Korean',
      difficulty: 'Beginner',
      systemPrompt: 'ROLE: test',
    });
  });

  after(async () => {
    if (user) await db.UserAccount.destroy({ where: { id: user.id } });
    if (scenario) await db.TutorScenario.destroy({ where: { id: scenario.id } });
    await db.sequelize.close().catch(() => {});
  });

  it('stores a session, its messages (with JSON feedback) and vocabulary', async () => {
    const session = await db.TutorSession.create({
      userId: user.id, scenarioId: scenario.id, targetLanguage: 'Korean', proficiencyLevel: 'Beginner',
    });
    assert.equal(session.status, 'active');
    assert.equal(session.saveHistory, true);
    assert.equal(session.voiceEnabled, false);

    const feedback = [{ type: 'grammar', original: '하나 잔', suggestion: '한 잔', note: 'Counters.' }];
    await db.TutorMessage.create({ sessionId: session.id, role: 'user', inputMode: 'text', content: '하나 잔 주세요', feedback });
    const [stored] = await db.TutorMessage.findAll({ where: { sessionId: session.id }, raw: true });
    const parsed = typeof stored.feedback === 'string' ? JSON.parse(stored.feedback) : stored.feedback;
    assert.deepEqual(parsed, feedback);

    await db.TutorVocabulary.create({ userId: user.id, sessionId: session.id, term: '한 잔', translation: 'one cup', language: 'Korean' });
    await assert.rejects(
      db.TutorVocabulary.create({ userId: user.id, sessionId: session.id, term: '한 잔', translation: 'one cup', language: 'Korean' }),
      /unique|Duplicate/i,
    );
  });

  it('deleting a session deletes its messages and keeps the vocabulary', async () => {
    const session = await db.TutorSession.create({ userId: user.id, targetLanguage: 'Korean', proficiencyLevel: 'Beginner' });
    await db.TutorMessage.create({ sessionId: session.id, role: 'assistant', content: '안녕하세요!' });
    const word = await db.TutorVocabulary.create({ userId: user.id, sessionId: session.id, term: `단어-${session.id}`, translation: 'word', language: 'Korean' });

    await session.destroy();
    assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
    await word.reload();
    assert.equal(word.sessionId, null);
  });

  it('a scenario used by a session cannot be deleted (deactivate it instead)', async () => {
    const session = await db.TutorSession.create({ userId: user.id, scenarioId: scenario.id, targetLanguage: 'Korean', proficiencyLevel: 'Beginner' });
    await assert.rejects(db.TutorScenario.destroy({ where: { id: scenario.id } }), /foreign key/i);
    await session.destroy();
  });

  it('deleting the user deletes their sessions, messages and vocabulary', async () => {
    const other = await db.UserAccount.create({
      email: `test+tutor-tables-${crypto.randomUUID()}@example.com`, password: 'x', firstName: 'Other', lastName: 'User',
    });
    const session = await db.TutorSession.create({ userId: other.id, targetLanguage: 'English', proficiencyLevel: 'Fluent' });
    await db.TutorMessage.create({ sessionId: session.id, role: 'assistant', content: 'Hi!' });
    await db.TutorVocabulary.create({ userId: other.id, term: 'hello', translation: '안녕', language: 'English' });

    await other.destroy();
    assert.equal(await db.TutorSession.count({ where: { userId: other.id } }), 0);
    assert.equal(await db.TutorMessage.count({ where: { sessionId: session.id } }), 0);
    assert.equal(await db.TutorVocabulary.count({ where: { userId: other.id } }), 0);
  });
});
