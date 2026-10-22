'use strict';

// One row per user per local day, for the Home Dashboard's trends and streak
// (tasks/003-progress-tracking.md, data-model.md → UserDailyActivity).
// `up` also backfills xpEarned / gamesCompleted from completed GameSession rows,
// grouped by the user's local date in JS (MySQL CONVERT_TZ needs time-zone
// tables that shared hosting may not have).
const COUNTERS = [
  'xpEarned',
  'gamesCompleted',
  'tutorMessages',
  'tutorSessions',
  'chatMessages',
  'speakingSeconds',
  'callMinutes',
  'callsCompleted',
];

const BATCH_SIZE = 500;

module.exports = {
  async up(queryInterface, Sequelize) {
    const counterColumns = Object.fromEntries(
      COUNTERS.map((name) => [name, { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 }])
    );

    await queryInterface.createTable('UserDailyActivity', {
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        primaryKey: true,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      activityDate: {
        type: Sequelize.DATEONLY,
        allowNull: false,
        primaryKey: true,
      },
      ...counterColumns,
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
    }, {
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci',
    });

    const sessions = await queryInterface.sequelize.query(
      `SELECT gs.userId, gs.completedAt, gs.xpEarned, up.default_time_zone AS timeZone
         FROM GameSession gs
         LEFT JOIN UserProfile up ON up.id = gs.userId
        WHERE gs.status = 'completed' AND gs.completedAt IS NOT NULL`,
      { type: Sequelize.QueryTypes.SELECT }
    );
    if (sessions.length === 0) return;

    const { groupSessionsByLocalDay } = await import('../Service/dailyActivityBackfill.js');
    const now = new Date();
    const rows = groupSessionsByLocalDay(sessions).map((row) => ({ ...row, createdAt: now, updatedAt: now }));
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      await queryInterface.bulkInsert('UserDailyActivity', rows.slice(i, i + BATCH_SIZE));
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('UserDailyActivity');
  },
};
