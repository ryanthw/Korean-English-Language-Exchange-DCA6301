'use strict';

// AI Tutor tables (tasks/026-tutor-backend.md; data-model.md → TutorScenario, TutorSession,
// TutorMessage, TutorVocabulary). Created in FK order, dropped in reverse.
// - TutorScenario has description_en/description_ko (G1, task 026 D3).
// - TutorSession.contextSummary holds the running summary of older turns, internal only (G4, D4).
// - TutorSession.scenarioId is RESTRICT: scenarios are deactivated (isActive), never deleted,
//   and NULL already means "free conversation".

const timestamps = (Sequelize) => ({
  createdAt: {
    allowNull: false,
    type: Sequelize.DATE,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
  },
  updatedAt: {
    allowNull: false,
    type: Sequelize.DATE,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
  },
});

const id = (Sequelize) => ({
  type: Sequelize.INTEGER,
  allowNull: false,
  autoIncrement: true,
  primaryKey: true,
});

const utf8mb4 = { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('TutorScenario', {
      id: id(Sequelize),
      slug: { type: Sequelize.STRING(80), allowNull: false, unique: true },
      title_en: { type: Sequelize.STRING(120), allowNull: false },
      title_ko: { type: Sequelize.STRING(120), allowNull: false },
      description_en: { type: Sequelize.TEXT, allowNull: false },
      description_ko: { type: Sequelize.TEXT, allowNull: false },
      targetLanguage: { type: Sequelize.STRING(20), allowNull: false },
      difficulty: { type: Sequelize.STRING(20), allowNull: false },
      systemPrompt: { type: Sequelize.TEXT, allowNull: false },
      isActive: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps(Sequelize),
    }, utf8mb4);
    await queryInterface.addIndex('TutorScenario', ['targetLanguage', 'isActive'], {
      name: 'TutorScenario_targetLanguage_isActive',
    });

    await queryInterface.createTable('TutorSession', {
      id: id(Sequelize),
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      scenarioId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'TutorScenario', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      targetLanguage: { type: Sequelize.STRING(20), allowNull: false },
      proficiencyLevel: { type: Sequelize.STRING(20), allowNull: false },
      status: {
        type: Sequelize.ENUM('active', 'completed', 'abandoned'),
        allowNull: false,
        defaultValue: 'active',
      },
      messageCount: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      xpEarned: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      summary: { type: Sequelize.TEXT, allowNull: true },
      contextSummary: { type: Sequelize.TEXT, allowNull: true },
      saveHistory: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      voiceEnabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      startedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      endedAt: { type: Sequelize.DATE, allowNull: true },
      ...timestamps(Sequelize),
    }, utf8mb4);
    await queryInterface.addIndex('TutorSession', ['userId', 'status'], { name: 'TutorSession_userId_status' });

    await queryInterface.createTable('TutorMessage', {
      id: id(Sequelize),
      sessionId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'TutorSession', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      role: { type: Sequelize.ENUM('user', 'assistant'), allowNull: false },
      inputMode: { type: Sequelize.ENUM('text', 'voice'), allowNull: true },
      content: { type: Sequelize.TEXT, allowNull: false },
      speechDurationMs: { type: Sequelize.INTEGER, allowNull: true },
      correctedText: { type: Sequelize.TEXT, allowNull: true },
      feedback: { type: Sequelize.JSON, allowNull: true },
      tokenCount: { type: Sequelize.INTEGER, allowNull: true },
      ...timestamps(Sequelize),
    }, utf8mb4);
    await queryInterface.addIndex('TutorMessage', ['sessionId', 'id'], { name: 'TutorMessage_sessionId_id' });

    await queryInterface.createTable('TutorVocabulary', {
      id: id(Sequelize),
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      sessionId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'TutorSession', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      term: { type: Sequelize.STRING(100), allowNull: false },
      translation: { type: Sequelize.STRING(255), allowNull: false },
      language: { type: Sequelize.STRING(20), allowNull: false },
      timesSeen: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      mastered: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      lastSeenAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      ...timestamps(Sequelize),
    }, utf8mb4);
    await queryInterface.addIndex('TutorVocabulary', ['userId', 'term', 'language'], {
      name: 'TutorVocabulary_userId_term_language',
      unique: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('TutorVocabulary');
    await queryInterface.dropTable('TutorMessage');
    await queryInterface.dropTable('TutorSession');
    await queryInterface.dropTable('TutorScenario');
  },
};
