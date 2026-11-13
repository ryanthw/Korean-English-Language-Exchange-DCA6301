// Friendship queries shared by services that don't otherwise depend on each other (the dashboard's
// social stats and the badges), so neither has to import the other (task 037 review).
import db from '../models/index.js';

/**
 * The user's friends: accepted FriendRequest rows with the user on either side (FriendRequest is
 * the source of truth, data-model.md). The dashboard and the friends badges both count this way.
 */
export function countFriends(userId) {
  const { Op } = db.Sequelize;
  return db.FriendRequest.count({
    where: { status: 'accepted', [Op.or]: [{ requesterId: userId }, { recipientId: userId }] },
  });
}
