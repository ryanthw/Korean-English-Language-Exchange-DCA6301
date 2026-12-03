'use strict';

// Writing Journal daily counters (tasks/060-journal-schema.md; data-model.md → UserDailyActivity):
// - journalChecks: successful journal checks today, for the per-user daily limit
//   (AI_DAILY_JOURNAL_CHECKS, task 062). Not practice.
// - journalEntries: 1 on the day's first successful check. Counts as practice for the streak and
//   trends, and is the once-a-day guard for journal XP (task 059, J2; task 063).
// Written through dailyActivityService.recordActivity like the other counters.
const COLUMNS = ['journalChecks', 'journalEntries'];

module.exports = {
  async up(queryInterface, Sequelize) {
    for (const column of COLUMNS) {
      await queryInterface.addColumn('UserDailyActivity', column, {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      });
    }
  },

  async down(queryInterface) {
    for (const column of [...COLUMNS].reverse()) {
      await queryInterface.removeColumn('UserDailyActivity', column);
    }
  },
};
