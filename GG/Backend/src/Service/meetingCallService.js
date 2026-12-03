// "Call connected" for scheduled meetings (task 030, D6KELE-59): counts one call per user per
// meeting per local day toward UserDailyActivity.callsCompleted.
import db from '../models/index.js';
import { localDateFor } from './localDate.js';
import { recordActivity } from './dailyActivityService.js';

/**
 * Records that `userId` was in a connected call for `meetingId`.
 * Returns { status: 'recorded' | 'duplicate' | 'forbidden' | 'notFound' }.
 * The dedupe row and the counter are written in one transaction, so a failure leaves neither
 * and the next report can count. Errors are rethrown for the caller to treat as non-fatal.
 */
export async function recordMeetingConnected(userId, meetingId, { at = new Date() } = {}) {
  const meeting = await db.Meeting.findByPk(meetingId, { attributes: ['id', 'user1_id', 'user2_id'] });
  if (!meeting) return { status: 'notFound' };
  if (meeting.user1_id !== userId && meeting.user2_id !== userId) return { status: 'forbidden' };

  const transaction = await db.sequelize.transaction();
  try {
    const profile = await db.UserProfile.findByPk(userId, { attributes: ['default_time_zone'], transaction });
    const activityDate = localDateFor(at, profile?.default_time_zone);
    // Bind, not replacements: Date replacements are formatted in the server's local zone (D6KELE-78).
    const [, meta] = await db.sequelize.query(
      'INSERT IGNORE INTO MeetingCallActivity (userId, meetingId, activityDate, createdAt) VALUES ($userId, $meetingId, $activityDate, $now)',
      { bind: { userId, meetingId, activityDate, now: new Date() }, transaction }
    );
    const inserted = (meta?.affectedRows ?? meta) > 0;
    if (inserted) await recordActivity(userId, { callsCompleted: 1 }, { transaction, at });
    await transaction.commit();
    return { status: inserted ? 'recorded' : 'duplicate' };
  } catch (err) {
    await transaction.rollback().catch(() => {});
    throw err;
  }
}
