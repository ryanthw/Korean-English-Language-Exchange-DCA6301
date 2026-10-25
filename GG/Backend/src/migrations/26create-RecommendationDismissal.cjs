'use strict';

// Dashboard "not now" dismissals (tasks/005-recommendations.md, data-model.md →
// RecommendationDismissal). One row per user per recommendation key; a repeat
// dismissal moves dismissedUntil forward. Stored in MySQL so it holds on every device.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('RecommendationDismissal', {
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        primaryKey: true,
        references: { model: 'useraccount', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      recKey: {
        type: Sequelize.STRING(100),
        allowNull: false,
        primaryKey: true,
      },
      dismissedUntil: {
        type: Sequelize.DATE,
        allowNull: false,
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
  },

  async down(queryInterface) {
    await queryInterface.dropTable('RecommendationDismissal');
  },
};
