'use strict';

// Remembers which scheduled-meeting calls already counted toward a user's daily activity
// (task 030, D6KELE-59). One row per user per meeting per local day; the unique key makes
// "count once" atomic across Passenger processes. meetingId has no FK on purpose.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('MeetingCallActivity', {
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        primaryKey: true,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      meetingId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        primaryKey: true,
      },
      activityDate: {
        type: Sequelize.DATEONLY,
        allowNull: false,
        primaryKey: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    }, {
      charset: 'utf8mb4',
      collate: 'utf8mb4_unicode_ci',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('MeetingCallActivity');
  },
};
