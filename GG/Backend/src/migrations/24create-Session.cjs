'use strict';

// Server-side login sessions (tasks/001-session-auth.md). Read and written by
// connect-session-sequelize through the `Session` model; `userId` lets us end
// every session of a user (account deletion).
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('Session', {
      sid: {
        type: Sequelize.STRING(36),
        allowNull: false,
        primaryKey: true,
      },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      expires: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      data: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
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
    await queryInterface.addIndex('Session', ['userId'], { name: 'Session_user' });
    await queryInterface.addIndex('Session', ['expires'], { name: 'Session_expires' });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('Session');
  },
};
