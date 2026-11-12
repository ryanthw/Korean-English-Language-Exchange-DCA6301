'use strict';

// The AI Tutor scenario catalog (task 026, D2): 14 rows from src/data/tutorScenarios.cjs,
// upserted by slug. Seeded by a migration because production (Plesk) runs `npm run migrate`
// but no seeders (same reason as 28seed-ProfileInterests).
const { TUTOR_SCENARIOS, upsertTutorScenarios } = require('../data/tutorScenarios.cjs');

module.exports = {
  async up(queryInterface) {
    await upsertTutorScenarios(queryInterface);
  },

  // Deletes the catalog rows no session uses. Rows a session still points to can't be deleted
  // (TutorSession.scenarioId is RESTRICT), so they are deactivated instead.
  async down(queryInterface) {
    const slugs = TUTOR_SCENARIOS.map((row) => row.slug);
    await queryInterface.sequelize.query(
      `DELETE FROM \`TutorScenario\`
        WHERE slug IN (?) AND id NOT IN (SELECT scenarioId FROM \`TutorSession\` WHERE scenarioId IS NOT NULL)`,
      { replacements: [slugs] },
    );
    await queryInterface.sequelize.query('UPDATE `TutorScenario` SET isActive = 0 WHERE slug IN (?)', {
      replacements: [slugs],
    });
  },
};
