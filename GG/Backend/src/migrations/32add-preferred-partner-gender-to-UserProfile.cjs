'use strict';

// Task 027 / D6KELE-26: the learner's preferred partner gender. NULL = no preference.
// A minor matching score factor, never a filter (docs/features/matching.md). Private:
// only the owner sees it (src/Service/profilePrivacy.js).
// Undo by name only: npx sequelize-cli db:migrate:undo --name 32add-preferred-partner-gender-to-UserProfile.cjs --config src/config/sequelize.config.cjs

const TABLE = 'UserProfile';
const COLUMN = 'preferred_partner_gender';

async function hasColumn(queryInterface) {
  const desc = await queryInterface.describeTable(TABLE);
  return Object.prototype.hasOwnProperty.call(desc, COLUMN);
}

module.exports = {
  async up(queryInterface, Sequelize) {
    if (await hasColumn(queryInterface)) return;
    await queryInterface.addColumn(TABLE, COLUMN, {
      type: Sequelize.STRING(32),
      allowNull: true,
      defaultValue: null,
      after: 'commitment_level',
    });
  },

  async down(queryInterface) {
    if (!(await hasColumn(queryInterface))) return;
    await queryInterface.removeColumn(TABLE, COLUMN);
  },
};
