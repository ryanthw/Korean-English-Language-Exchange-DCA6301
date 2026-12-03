'use strict';

// Writing Journal entries (tasks/060-journal-schema.md; data-model.md → JournalEntry;
// features/writing-journal.md). One entry per user per local day: the unique key enforces it.
// That unique key also serves the history list (WHERE userId = ? ORDER BY entryDate DESC) with a
// backward index scan, so there is no second (userId, entryDate DESC) index (task 060, D1).

const utf8mb4 = { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('JournalEntry', {
      id: { type: Sequelize.INTEGER, allowNull: false, autoIncrement: true, primaryKey: true },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      entryDate: { type: Sequelize.DATEONLY, allowNull: false },
      targetLanguage: { type: Sequelize.STRING(20), allowNull: false },
      content: { type: Sequelize.TEXT, allowNull: false },
      checkedContent: { type: Sequelize.TEXT, allowNull: true },
      correctedText: { type: Sequelize.TEXT, allowNull: true },
      feedback: { type: Sequelize.JSON, allowNull: true },
      overallComment: { type: Sequelize.TEXT, allowNull: true },
      checkCount: { type: Sequelize.TINYINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      checkedAt: { type: Sequelize.DATE, allowNull: true },
      xpAwarded: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      tokenCount: { type: Sequelize.INTEGER, allowNull: true },
      model: { type: Sequelize.STRING(64), allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
    }, utf8mb4);
    await queryInterface.addIndex('JournalEntry', ['userId', 'entryDate'], {
      name: 'JournalEntry_userId_entryDate',
      unique: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('JournalEntry');
  },
};
