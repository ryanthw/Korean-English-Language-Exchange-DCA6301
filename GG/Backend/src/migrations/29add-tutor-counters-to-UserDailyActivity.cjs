'use strict';

// AI Tutor daily counters (tasks/026-tutor-backend.md, D8; api.md → AI rate limiting):
// - aiOtherCalls: AI calls other than tutor messages (tutor session start/end), for the per-user
//   daily limit (AI_DAILY_OTHER_CALLS).
// - tutorXpEarned: XP earned from the tutor today, for the daily tutor XP cap (ai-tutor.md Behavior 5).
// Written through dailyActivityService.recordActivity like the other counters.
const COLUMNS = ['aiOtherCalls', 'tutorXpEarned'];

module.exports = {
  async up(queryInterface, Sequelize) {
    for (const column of COLUMNS) {
      await queryInterface.addColumn('UserDailyActivity', column, {
        type: Sequelize.INTEGER,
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
