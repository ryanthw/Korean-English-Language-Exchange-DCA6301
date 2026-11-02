// Home Dashboard activity feed (task 022, D6KELE-49; home-dashboard.md → Integration contract →
// `ActivityItem`, Rules → Activity feed writers). The writers below are the only code that inserts
// ActivityEvent rows; they never throw, so a failed event can't fail the action that caused it.
// Security (security.md): a user only ever reads or marks their own rows (`recipientId`).
import db from '../models/index.js';
import { ACTIVITY_EVENT_TYPES } from '../models/ActivityEvent.js';
import { formatInZone } from './meetingSchedule.js';
import { toPublicUser } from './upcomingService.js';

export { ACTIVITY_EVENT_TYPES };

export const FEED_LIMIT = 20;
export const MAX_FEED_LIMIT = 50;
export const PREVIEW_MAX_LENGTH = 120;
export const READ_IDS_MAX = 50;
const ENTITY_TYPE_MAX_LENGTH = 30;

const toPositiveInt = (value) => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * `previewText` for the feed: whitespace collapsed, at most 120 characters (code points, so an
 * emoji or Hangul syllable is never split). Longer text ends with '…'. Anything else → ''.
 */
export function truncatePreview(text) {
  if (typeof text !== 'string') return '';
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  if (chars.length <= PREVIEW_MAX_LENGTH) return chars.join('');
  return `${chars.slice(0, PREVIEW_MAX_LENGTH - 1).join('')}…`;
}

/**
 * The row to insert, or `null` when the event shouldn't be stored: unknown type, no valid
 * recipient or entity type, or the recipient is the actor (no events about your own actions).
 */
export function buildEventRow({ recipientId, actorId = null, eventType, entityType, entityId = null, previewText = '' } = {}) {
  const recipient = toPositiveInt(recipientId);
  const actor = toPositiveInt(actorId);
  if (!recipient || !ACTIVITY_EVENT_TYPES.includes(eventType)) return null;
  if (typeof entityType !== 'string' || entityType === '' || entityType.length > ENTITY_TYPE_MAX_LENGTH) return null;
  if (actor !== null && actor === recipient) return null;
  return {
    recipientId: recipient,
    actorId: actor,
    eventType,
    entityType,
    entityId: toPositiveInt(entityId),
    previewText: truncatePreview(previewText),
  };
}

/**
 * Stores one feed event for `recipientId`. Never throws (with or without a transaction):
 * logs and returns `false` instead, so the caller's action always goes through (plan D4).
 * @returns {Promise<boolean>} whether a row was saved
 */
export async function recordEvent(event, { transaction } = {}) {
  try {
    const row = buildEventRow(event);
    if (!row) return false;
    await db.ActivityEvent.create(row, { transaction });
    return true;
  } catch (err) {
    console.error(`[activity] recordEvent ${event?.eventType} failed:`, err?.message || err);
    return false;
  }
}

/**
 * Stores several events in one insert (team quests: one per member). Invalid ones are skipped.
 * Never throws. @returns {Promise<number>} rows saved
 */
export async function recordEvents(events, { transaction } = {}) {
  try {
    const rows = (Array.isArray(events) ? events : []).map(buildEventRow).filter(Boolean);
    if (rows.length === 0) return 0;
    await db.ActivityEvent.bulkCreate(rows, { transaction });
    return rows.length;
  } catch (err) {
    console.error('[activity] recordEvents failed:', err?.message || err);
    return 0;
  }
}

/** `quest_completed` for one user (individual quests). Never throws. */
export function recordQuestCompleted(userId, quest) {
  return recordEvent({
    recipientId: userId,
    actorId: null,
    eventType: 'quest_completed',
    entityType: 'quest',
    entityId: quest?.id,
    previewText: quest?.title,
  });
}

/** `quest_completed` for every current member of the team (plan D2). Never throws. */
export async function recordTeamQuestCompleted(teamId, quest) {
  try {
    const members = await db.TeamMember.findAll({ where: { teamId }, attributes: ['userId'], raw: true });
    return await recordEvents(members.map((m) => ({
      recipientId: m.userId,
      actorId: null,
      eventType: 'quest_completed',
      entityType: 'quest',
      entityId: quest?.id,
      previewText: quest?.title,
    })));
  } catch (err) {
    console.error('[activity] team quest event failed:', err?.message || err);
    return 0;
  }
}

/**
 * `ActivityItem` (contract) from an ActivityEvent row. Only the contract's keys, so no
 * recipient id or other internal columns reach the browser.
 * @param usersById Map of user id → PublicUser (a missing actor → `null`)
 */
export function shapeActivityItem(row, usersById, timeZone = 'UTC') {
  const actorId = toPositiveInt(row.actorId);
  return {
    id: Number(row.id),
    type: row.eventType,
    actor: actorId ? usersById.get(actorId) ?? null : null,
    preview: row.previewText ?? '',
    entityType: row.entityType,
    entityId: toPositiveInt(row.entityId),
    isRead: Boolean(row.isRead),
    createdAt: formatInZone(row.createdAt, timeZone),
  };
}

/**
 * `{ ids }` of POST /api/dashboard/activity/read: 1–50 positive integers (numbers, not strings).
 * @returns {number[] | null} the unique ids, or `null` when the body is invalid
 */
export function parseReadIds(body) {
  const ids = body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > READ_IDS_MAX) return null;
  if (!ids.every((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)) return null;
  return [...new Set(ids)];
}

const normalizeLimit = (limit) => {
  const n = toPositiveInt(limit);
  return n ? Math.min(n, MAX_FEED_LIMIT) : FEED_LIMIT;
};

/**
 * `activity` section of the dashboard summary: the caller's newest events (20 by default), newest
 * first, `createdAt` in the user's time zone. 3 queries whatever the data size.
 */
export async function getActivityFeed(userId, { limit = FEED_LIMIT } = {}) {
  const [rows, profile] = await Promise.all([
    db.ActivityEvent.findAll({
      where: { recipientId: userId },
      attributes: ['id', 'actorId', 'eventType', 'entityType', 'entityId', 'previewText', 'isRead', 'createdAt'],
      order: [['createdAt', 'DESC'], ['id', 'DESC']],
      limit: normalizeLimit(limit),
      raw: true,
    }),
    db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], raw: true }),
  ]);
  if (rows.length === 0) return [];

  const actorIds = [...new Set(rows.map((r) => toPositiveInt(r.actorId)).filter(Boolean))];
  const users = actorIds.length === 0 ? [] : await db.UserAccount.findAll({
    where: { id: actorIds },
    attributes: ['id', 'firstName', 'profileImage'],
    raw: true,
  });
  const usersById = new Map(users.map((u) => [Number(u.id), toPublicUser(u)]));
  return rows.map((row) => shapeActivityItem(row, usersById, profile?.default_time_zone));
}

/**
 * Marks the caller's events with these ids as read. Ids that belong to other users (or don't
 * exist) are ignored. @returns {Promise<number>} rows changed
 */
export async function markRead(userId, ids) {
  if (!Array.isArray(ids) || ids.length === 0) return 0;
  const [changed] = await db.ActivityEvent.update(
    { isRead: true },
    { where: { recipientId: userId, id: ids, isRead: false } }
  );
  return changed;
}
