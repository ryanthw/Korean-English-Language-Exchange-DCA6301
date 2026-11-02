'use strict';

// Dashboard activity feed (tasks/022-activity-feed.md, data-model.md → ActivityEvent).
// One row per thing that happened to `recipientId`, the only user who can see it.
// entityType/entityId are polymorphic on purpose (no DB FK).
const EVENT_TYPES = [
  'message',
  'postcard',
  'friend_request',
  'challenge',
  'team_invite',
  'badge_earned',
  'meeting',
  'quest_completed',
];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('ActivityEvent', {
      id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
      },
      recipientId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      actorId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      eventType: {
        type: Sequelize.ENUM(...EVENT_TYPES),
        allowNull: false,
      },
      entityType: {
        type: Sequelize.STRING(30),
        allowNull: false,
      },
      entityId: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      previewText: {
        type: Sequelize.STRING(120),
        allowNull: false,
        defaultValue: '',
      },
      isRead: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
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

    await queryInterface.addIndex('ActivityEvent', ['recipientId', 'createdAt'], {
      name: 'ActivityEvent_recipientId_createdAt',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('ActivityEvent');
  },
};
