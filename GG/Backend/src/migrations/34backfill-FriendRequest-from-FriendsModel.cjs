'use strict';

// Task 037 review (D6KELE-55, R1): the friends badges and the dashboard count accepted
// FriendRequest rows, but friendships made before migration 16 exist only in FriendsModel, which
// the friends list still reads. Adds an accepted FriendRequest for each accepted FriendsModel pair
// that has no FriendRequest row at all. Data only; no schema change.
//
// A pair that already has a FriendRequest row in another status (pending, removed, ...) can't get
// a second one (unique pair key) and is left alone; `up` logs how many there are.
//
// Backfilled rows have respondedAt and lastActionBy NULL. Accepting through the app always sets
// both, which is how `down` tells the backfilled rows apart.
const PAIRS_WITHOUT_REQUEST = `
  FROM (
    SELECT LEAST(f.\`user1_ID\`, f.\`user2_ID\`) AS a,
           GREATEST(f.\`user1_ID\`, f.\`user2_ID\`) AS b,
           MAX(f.\`requester_id\`) AS requester
      FROM \`FriendsModel\` f
     WHERE f.\`status\` = 'accepted' AND f.\`user1_ID\` <> f.\`user2_ID\`
     GROUP BY a, b
  ) p
  JOIN \`useraccount\` ua ON ua.\`id\` = p.a
  JOIN \`useraccount\` ub ON ub.\`id\` = p.b
  WHERE NOT EXISTS (
    SELECT 1 FROM \`FriendRequest\` r WHERE r.\`pairUser1Id\` = p.a AND r.\`pairUser2Id\` = p.b
  )`;

module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;
    const countRequests = async () =>
      (await sequelize.query('SELECT COUNT(*) AS n FROM `FriendRequest`'))[0][0].n;
    const before = await countRequests();
    await sequelize.query(
      'INSERT INTO `FriendRequest` ' +
        '(`requesterId`, `recipientId`, `pairUser1Id`, `pairUser2Id`, `status`, `createdAt`, `updatedAt`) ' +
        // The requester is known only when FriendsModel recorded it; otherwise the lower id.
        'SELECT IF(p.requester = p.b, p.b, p.a), IF(p.requester = p.b, p.a, p.b), p.a, p.b, ' +
        "'accepted', NOW(), NOW()" +
        PAIRS_WITHOUT_REQUEST
    );
    const [[{ blocked }]] = await sequelize.query(
      'SELECT COUNT(*) AS blocked FROM (' +
        'SELECT DISTINCT LEAST(f.`user1_ID`, f.`user2_ID`) AS a, GREATEST(f.`user1_ID`, f.`user2_ID`) AS b ' +
        "FROM `FriendsModel` f WHERE f.`status` = 'accepted') p " +
        'JOIN `FriendRequest` r ON r.`pairUser1Id` = p.a AND r.`pairUser2Id` = p.b ' +
        "WHERE r.`status` <> 'accepted'"
    );
    console.log(
      `34backfill-FriendRequest-from-FriendsModel: added ${(await countRequests()) - before} accepted ` +
        `FriendRequest rows; ${blocked} FriendsModel pairs have a non-accepted FriendRequest and were left alone`
    );
  },

  // Removes the backfilled rows only while the FriendsModel pair still exists, so a friendship
  // removed or changed through the app since then is not touched.
  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DELETE r FROM `FriendRequest` r ' +
        'JOIN `FriendsModel` f ON LEAST(f.`user1_ID`, f.`user2_ID`) = r.`pairUser1Id` ' +
        'AND GREATEST(f.`user1_ID`, f.`user2_ID`) = r.`pairUser2Id` ' +
        "WHERE r.`status` = 'accepted' AND r.`respondedAt` IS NULL AND r.`lastActionBy` IS NULL"
    );
  },
};
