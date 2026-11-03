'use strict';

// D6KELE-53 bug 1: the profile UI offers these labels (Frontend/src/app/constants/profileInterests.ts)
// and no longer creates missing catalog rows (POST /interests is admin-only), so the catalog must
// already hold every one. INSERT IGNORE skips labels that exist (unique on interest_name).
const PROFILE_INTEREST_LABELS = [
  'K-pop',
  'Gaming',
  'Cooking',
  'Movies',
  'Sports',
  'Art',
  'Music',
  'Technology',
  'Travel',
  'Anime',
];

// Already in the original catalog seed (Music, Sports, Travel), so `down` must keep them.
const ORIGINAL_LABELS = ['Music', 'Sports', 'Travel'];

module.exports = {
  async up(queryInterface) {
    for (const label of PROFILE_INTEREST_LABELS) {
      await queryInterface.sequelize.query('INSERT IGNORE INTO `Interest` (`interest_name`) VALUES (?)', {
        replacements: [label],
      });
    }
  },

  // Only removes labels this migration may have added and no user has picked, so rolling back
  // never drops a user's saved interest or an original catalog row.
  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DELETE i FROM `Interest` i LEFT JOIN `UserInterest` ui ON ui.`interest_id` = i.`id` ' +
        'WHERE i.`interest_name` IN (?) AND ui.`interest_id` IS NULL',
      { replacements: [PROFILE_INTEREST_LABELS.filter((l) => !ORIGINAL_LABELS.includes(l))] }
    );
  },

  // Not used by sequelize-cli; test/profileInterests.test.js checks it against the UI list.
  PROFILE_INTEREST_LABELS,
};
