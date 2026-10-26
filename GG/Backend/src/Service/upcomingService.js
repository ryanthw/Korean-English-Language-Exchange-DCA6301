// "Up next" section of the Home Dashboard (task 007, D6KELE-23; home-dashboard.md →
// Integration contract → `upcoming`). The dashboard summary (D6KELE-19) calls getUpcoming
// with the session user's id. The shaping helpers are pure and exported for tests.
import db from '../models/index.js';
import { normalizeTimeZone } from './localDate.js';
import { nextOccurrence, formatInZone } from './meetingSchedule.js';

export const MEETING_LIMIT = 5;
const MEETING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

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
 * `upcoming.meetings`: each slot's next start at or after `at`, in the viewer's zone,
 * soonest first, at most MEETING_LIMIT. Rows with an unparseable slot or a missing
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
    if (!occurrence || occurrence.start - now > MEETING_WINDOW_MS) continue;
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

/** Rows for the section: a fixed number of queries whatever the data size (no N+1). */
export async function fetchUpcomingRows(userId) {
  const [profile, meetings] = await Promise.all([
    db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true }),
    fetchMeetings(userId),
  ]);
  const ids = new Set();
  for (const row of meetings) {
    ids.add(Number(row.user1_id) === Number(userId) ? Number(row.user2_id) : Number(row.user1_id));
  }
  const users = await fetchUsers([...ids]);
  return { timeZone: profile?.default_time_zone, meetings, users };
}

/** `upcoming` section of the dashboard summary for the session user. */
export async function getUpcoming(userId, { at = new Date() } = {}) {
  const rows = await fetchUpcomingRows(userId);
  return {
    meetings: shapeMeetings(
      { viewerId: userId, timeZone: rows.timeZone, meetings: rows.meetings, usersById: toUsersById(rows.users) },
      at
    ),
    pending: emptyPending(),
  };
}
