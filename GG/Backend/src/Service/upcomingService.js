// "Up next" section of the Home Dashboard (task 007, D6KELE-23; home-dashboard.md →
// Integration contract → `upcoming`). The dashboard summary (D6KELE-19) calls getUpcoming
// with the session user's id. The shaping helpers are pure and exported for tests.
import db from '../models/index.js';
import { normalizeTimeZone } from './localDate.js';
import { nextOccurrence, formatInZone, parseSlot } from './meetingSchedule.js';

export const MEETING_LIMIT = 5;
export const PENDING_ITEM_LIMIT = 10;

// v5 marks stale challenges `expired` and stale rings `missed` only when their own routes
// run, so rows past these ages can still say pending/ringing. Same values as v5:
export const CHALLENGE_EXPIRY_MS = 24 * 60 * 60 * 1000; // route/challengeRoutes.js (expireThreshold)
export const CALL_RING_TIMEOUT_MS = 45 * 1000; // route/callInviteRoutes.js (RING_TIMEOUT_MS)

const emptyPending = () => ({ friendRequests: 0, challenges: 0, teamInvites: 0, callInvites: 0, items: [] });

/** What a brand-new user gets (contract → Empty shapes). A new object on every call. */
export const emptyUpcoming = () => ({ meetings: [], pending: emptyPending() });

/** `PublicUser` from a useraccount row: never email or other private fields. */
export function toPublicUser(row) {
  return { id: Number(row.id), firstName: row.firstName ?? '', photo: row.profileImage || null };
}

const toUsersById = (rows) => new Map(rows.map((row) => [Number(row.id), toPublicUser(row)]));

const cleanText = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/**
 * `upcoming.meetings`: each slot's current or next occurrence (kept until it ends), in the viewer's zone,
 * soonest first, at most MEETING_LIMIT. nextOccurrence looks at most 7 local days ahead (and 1 back), so
 * there is no elapsed-time window (it would drop a meeting in the week the clocks go back,
 * when next week's slot is 7 days + 1 h away). Rows with an unparseable slot or a missing
 * partner account are skipped.
 *
 * @param meetings   MeetingModel rows ({ id, user1_id, user2_id, day_of_week, start_time, end_time, topic? })
 * @param usersById  Map of user id → PublicUser
 */
export function shapeMeetings({ viewerId, timeZone, meetings, usersById }, at = new Date()) {
  const zone = normalizeTimeZone(timeZone);
  const now = new Date(at);
  const upcoming = [];
  for (const row of meetings) {
    const partnerId = Number(row.user1_id) === Number(viewerId) ? Number(row.user2_id) : Number(row.user1_id);
    const partner = usersById.get(partnerId);
    if (!partner) continue;
    const occurrence = nextOccurrence(
      { dayOfWeek: row.day_of_week, startTime: row.start_time, endTime: row.end_time },
      now,
      zone
    );
    if (!occurrence) continue;
    upcoming.push({ row, partner, occurrence });
  }
  upcoming.sort((a, b) => a.occurrence.start - b.occurrence.start || Number(a.row.id) - Number(b.row.id));
  return upcoming.slice(0, MEETING_LIMIT).map(({ row, partner, occurrence }) => ({
    id: Number(row.id),
    partner,
    startsAt: formatInZone(occurrence.start, zone),
    endsAt: formatInZone(occurrence.end, zone),
    topic: cleanText(row.topic),
  }));
}

const PENDING_TYPE_ORDER = { friendRequest: 0, challenge: 1, teamInvite: 2 };

/**
 * `upcoming.pending`: the four counts, plus the newest friend requests, challenges and
 * team invites merged into one list (at most PENDING_ITEM_LIMIT). Counts include items
 * that aren't in the list. Items whose sender account is missing are left out of the list.
 *
 * @param friendRequests/challenges/teamInvites  { count, rows } from findAndCountAll
 * @param callInvites  number
 * @param usersById    Map of user id → PublicUser
 */
export function shapePending({ timeZone, friendRequests, challenges, teamInvites, callInvites, usersById }) {
  const zone = normalizeTimeZone(timeZone);
  const candidates = [
    ...friendRequests.rows.map((row) => ({ type: 'friendRequest', row, fromId: row.requesterId, detail: null })),
    ...challenges.rows.map((row) => ({ type: 'challenge', row, fromId: row.challengerId, detail: cleanText(row.gameType) })),
    ...teamInvites.rows.map((row) => ({ type: 'teamInvite', row, fromId: row.inviterId, detail: cleanText(row.Team?.name) })),
  ];
  const items = candidates
    .map((item) => ({ ...item, from: usersById.get(Number(item.fromId)), createdAt: new Date(item.row.createdAt) }))
    .filter((item) => item.from && !Number.isNaN(item.createdAt.getTime()))
    .sort((a, b) => b.createdAt - a.createdAt
      || PENDING_TYPE_ORDER[a.type] - PENDING_TYPE_ORDER[b.type]
      || Number(b.row.id) - Number(a.row.id))
    .slice(0, PENDING_ITEM_LIMIT)
    .map(({ type, row, from, detail, createdAt }) => ({
      type,
      id: Number(row.id),
      from,
      detail,
      createdAt: formatInZone(createdAt, zone),
    }));
  return {
    friendRequests: Number(friendRequests.count) || 0,
    challenges: Number(challenges.count) || 0,
    teamInvites: Number(teamInvites.count) || 0,
    callInvites: Number(callInvites) || 0,
    items,
  };
}

const isMissingTable = (err) =>
  err?.original?.code === 'ER_NO_SUCH_TABLE' || /doesn't exist|does not exist/i.test(err?.message || '');

/**
 * Ringing call invites to the user that haven't timed out. VideoCallInvite has no
 * migration (only `sequelize.sync()` creates it), so a DB without the table counts 0.
 */
async function countRingingCalls(userId, at) {
  try {
    return await db.VideoCallInvite.count({
      where: {
        calleeId: userId,
        status: 'ringing',
        createdAt: { [db.Sequelize.Op.gte]: new Date(at.getTime() - CALL_RING_TIMEOUT_MS) },
      },
    });
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    return 0;
  }
}

/** Pending items sent to the user: 2 queries per type (count + newest rows), 1 for calls. */
async function fetchPending(userId, at) {
  const { Op } = db.Sequelize;
  const newest = { order: [['createdAt', 'DESC'], ['id', 'DESC']], limit: PENDING_ITEM_LIMIT, raw: true };
  const [friendRequests, challenges, teamInvites, callInvites] = await Promise.all([
    db.FriendRequest.findAndCountAll({
      where: { recipientId: userId, status: 'pending' },
      attributes: ['id', 'requesterId', 'createdAt'],
      ...newest,
    }),
    db.Challenge.findAndCountAll({
      where: {
        challengedId: userId,
        status: 'pending',
        createdAt: { [Op.gte]: new Date(at.getTime() - CHALLENGE_EXPIRY_MS) },
      },
      attributes: ['id', 'challengerId', 'gameType', 'createdAt'],
      ...newest,
    }),
    db.TeamInvite.findAndCountAll({
      where: { inviteeId: userId, status: 'pending' },
      attributes: ['id', 'inviterId', 'createdAt'],
      include: [{ model: db.Team, attributes: ['name'] }],
      nest: true,
      ...newest,
    }),
    countRingingCalls(userId, at),
  ]);
  return { friendRequests, challenges, teamInvites, callInvites };
}

/** The user's meetings, as either participant. Same `Unknown column` fallback as meetingController. */
async function fetchMeetings(userId) {
  try {
    return await db.Meeting.findAll({
      where: { [db.Sequelize.Op.or]: [{ user1_id: userId }, { user2_id: userId }] },
      attributes: ['id', 'user1_id', 'user2_id', 'day_of_week', 'start_time', 'end_time', 'topic'],
      raw: true,
    });
  } catch (err) {
    if (!/Unknown column|does not exist/i.test(err?.message || String(err))) throw err;
    // DBs without the newer `topic`/`zoom_link` columns: topic comes back null.
    const table = db.sequelize.getQueryInterface().quoteIdentifier(db.Meeting.getTableName());
    return db.sequelize.query(
      `SELECT id, user1_id, user2_id, day_of_week, start_time, end_time FROM ${table} WHERE user1_id = ? OR user2_id = ?`,
      { replacements: [userId, userId], type: db.Sequelize.QueryTypes.SELECT }
    );
  }
}

/** One query for every user the section shows; only the PublicUser columns are read. */
async function fetchUsers(ids) {
  if (ids.length === 0) return [];
  return db.UserAccount.findAll({
    where: { id: ids },
    attributes: ['id', 'firstName', 'profileImage'],
    raw: true,
  });
}

/**
 * Rows for the section: at most 10 queries whatever the data size (no N+1). Profile,
 * meetings and the 7 pending queries run in parallel, then one query for every user shown.
 */
export async function fetchUpcomingRows(userId, at = new Date()) {
  const now = new Date(at);
  const [profile, meetings, pending] = await Promise.all([
    db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true }),
    fetchMeetings(userId),
    fetchPending(userId, now),
  ]);
  const ids = new Set();
  for (const row of meetings) {
    ids.add(Number(row.user1_id) === Number(userId) ? Number(row.user2_id) : Number(row.user1_id));
  }
  for (const row of pending.friendRequests.rows) ids.add(Number(row.requesterId));
  for (const row of pending.challenges.rows) ids.add(Number(row.challengerId));
  for (const row of pending.teamInvites.rows) ids.add(Number(row.inviterId));
  const users = await fetchUsers([...ids]);
  return { timeZone: profile?.default_time_zone, meetings, pending, users };
}

/** `upcoming` section of the dashboard summary for the session user. */
export async function getUpcoming(userId, { at = new Date() } = {}) {
  const rows = await fetchUpcomingRows(userId, at);
  const usersById = toUsersById(rows.users);
  for (const row of rows.meetings) {
    if (!parseSlot({ dayOfWeek: row.day_of_week, startTime: row.start_time, endTime: row.end_time })) {
      console.warn(`[upcoming] skipping meeting ${row.id}: unparseable slot (${row.day_of_week} ${row.start_time}-${row.end_time})`);
    }
  }
  return {
    meetings: shapeMeetings({ viewerId: userId, timeZone: rows.timeZone, meetings: rows.meetings, usersById }, at),
    pending: shapePending({ timeZone: rows.timeZone, ...rows.pending, usersById }),
  };
}
