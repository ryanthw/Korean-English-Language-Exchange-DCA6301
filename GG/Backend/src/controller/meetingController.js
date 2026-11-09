import db from "../models/index.js";
import { Op } from "sequelize";
import { pool } from "../config/connectDB.js";
import { recordMeetingConnected } from "../Service/meetingCallService.js";

export const getMeetingsForUser = async (req, res) => {

  try {
    const userId = Number(req.params.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: "Invalid userId" });
    }
    console.log("Fetching meetings for user:", userId);

    let meetings;
    try {
      meetings = await db.Meeting.findAll({
        where: {
          [Op.or]: [
            { user1_id: userId },
            { user2_id: userId }
          ]
        },
        order: [
          ["day_of_week", "ASC"],
          ["start_time", "ASC"],
        ],
      });
    } catch (ormErr) {
      const raw = ormErr?.message || String(ormErr);
      if (!/Unknown column|does not exist/i.test(raw)) throw ormErr;
      // Backward-compatible fallback for DBs missing newer Meeting columns.
      const [rows] = await pool.execute(
        `SELECT id, user1_id, user2_id, day_of_week, start_time, end_time, created_at AS createdAt, updated_at AS updatedAt
         FROM MeetingModel
         WHERE user1_id = ? OR user2_id = ?
         ORDER BY day_of_week ASC, start_time ASC`,
        [userId, userId]
      );
      meetings = rows;
    }

    return res.json(meetings);
  } catch (err) {
    console.error("GET MEETINGS ERROR:", err);
    return res.status(500).json({
      error: "Failed to fetch meetings",
      details: err.toString()
    });
  }
};

// POST /api/v1/meetings/:meetingId/connected — the caller saw their partner in the call (task 030).
// Identity is the session user. Recording failures never fail the call: answer 204 and log.
export const reportMeetingConnected = async (req, res) => {
  const meetingId = Number(req.params.meetingId);
  if (!Number.isInteger(meetingId) || meetingId <= 0) {
    return res.status(400).json({ code: "VALIDATION_ERROR", message: "Invalid meetingId" });
  }
  try {
    const { status } = await recordMeetingConnected(req.user.id, meetingId);
    if (status === "notFound") return res.status(404).json({ code: "NOT_FOUND", message: "Meeting not found." });
    if (status === "forbidden") return res.status(403).json({ code: "FORBIDDEN", message: "You are not part of this meeting." });
  } catch (err) {
    console.error("Failed to record meeting call (non-fatal):", err.message);
  }
  return res.status(204).end();
};
