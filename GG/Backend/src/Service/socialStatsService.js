// "Social stats" section of the Home Dashboard (task 015, D6KELE-44; home-dashboard.md →
// Integration contract → `SocialStats`). The dashboard summary (D6KELE-19) calls getSocialStats
// with the session user's id. The date helpers and shaping are pure and exported for tests.
import db from '../models/index.js';
import { localDateFor, normalizeTimeZone, weekStart } from './localDate.js';
import { localToInstant } from './meetingSchedule.js';
import { toPublicUser } from './upcomingService.js';

export const PARTNER_WINDOW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** What a brand-new user gets (contract → Empty shapes). A new object on every call. */
export const emptySocialStats = () => ({
  friends: 0,
  messagesThisWeek: 0,
  callsAndMeetingsThisWeek: 0,
  mostActivePartner: null,
});

/**
 * This week in the user's zone: `monday` ('YYYY-MM-DD', for UserDailyActivity) and `since`,
 * the instant of Monday 00:00 local (for timestamp columns, which are stored in UTC).
 */
export function weekWindow(at = new Date(), timeZone = 'UTC') {
  const zone = normalizeTimeZone(timeZone);
  const monday = weekStart(localDateFor(at, zone));
  return { monday, since: localToInstant(monday, 0, zone) };
}

const toCount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** The contract shape from the query results. `partner` is a useraccount row or null. */
export function shapeSocialStats({ friends, messagesThisWeek, callsThisWeek, partner } = {}) {
  return {
    friends: toCount(friends),
    messagesThisWeek: toCount(messagesThisWeek),
    callsAndMeetingsThisWeek: toCount(callsThisWeek),
    mostActivePartner: partner ? toPublicUser(partner) : null,
  };
}

/**
 * The person with the most messages exchanged with `userId` (both directions) since `since`.
 * Chats are grouped by the other person, since v5 can create several chats for one pair.
 * ChatModel's ids are VARCHAR in schema.mysql.sql but INT in the v5 import, so they're compared
 * with a text constant (index-friendly for both) and the partner id is cast once.
 * Ties: the most recent message, then the lower id (task 015, D3). Deleted accounts and
 * chats with oneself are skipped (D4). Only current friends (an accepted FriendRequest) count:
 * the card links to /chat/{id}, which only opens chats with friends (task 017 review).
 */
async function findMostActivePartner(userId, since) {
  const [row] = await db.sequelize.query(
    `SELECT ua.id, ua.firstName, ua.profileImage
       FROM (
         SELECT CAST(CASE WHEN c.senderId = $userIdText THEN c.receiverId ELSE c.senderId END AS UNSIGNED) AS partnerId,
                COUNT(*) AS messages,
                MAX(m.createdAt) AS lastAt
           FROM ChatModel c
           JOIN MessageModel m ON m.chatId = c.id
          WHERE (c.senderId = $userIdText OR c.receiverId = $userIdText)
            AND m.createdAt >= $since
          GROUP BY partnerId
       ) t
       JOIN useraccount ua ON ua.id = t.partnerId
      WHERE t.partnerId <> $userId
        AND EXISTS (
          SELECT 1 FROM FriendRequest f
           WHERE f.pairUser1Id = LEAST(t.partnerId, $userId)
             AND f.pairUser2Id = GREATEST(t.partnerId, $userId)
             AND f.status = 'accepted'
        )
      ORDER BY t.messages DESC, t.lastAt DESC, ua.id
      LIMIT 1`,
    {
      // Bind, not replacements: Date replacements are formatted in the server's local zone.
      bind: { userId, userIdText: String(userId), since },
      type: db.Sequelize.QueryTypes.SELECT,
    }
  );
  return row ?? null;
}

/**
 * The user's friends: accepted FriendRequest rows with the user on either side (FriendRequest is
 * the source of truth, data-model.md). The friends badges count the same way (task 036).
 */
export function countFriends(userId) {
  const { Op } = db.Sequelize;
  return db.FriendRequest.count({
    where: { status: 'accepted', [Op.or]: [{ requesterId: userId }, { recipientId: userId }] },
  });
}

/**
 * `social` block of the dashboard summary. The time zone, then 4 queries in parallel,
 * whatever the user's data.
 */
export async function getSocialStats(userId, { at = new Date() } = {}) {
  const { Op } = db.Sequelize;
  const now = new Date(at);
  const profile = await db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true });
  const { monday, since } = weekWindow(now, profile?.default_time_zone);

  const [friends, messagesThisWeek, callsThisWeek, partner] = await Promise.all([
    countFriends(userId),
    // No upper bound on either: rows stamped after `at` (clock skew) still count this week.
    db.MessageModel.count({ where: { senderId: userId, createdAt: { [Op.gte]: since } } }),
    db.UserDailyActivity.sum('callsCompleted', { where: { userId, activityDate: { [Op.gte]: monday } } }),
    findMostActivePartner(userId, new Date(now.getTime() - PARTNER_WINDOW_DAYS * DAY_MS)),
  ]);

  return shapeSocialStats({ friends, messagesThisWeek, callsThisWeek, partner });
}
