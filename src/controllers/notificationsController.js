const db = require("../config/db");
const AppError = require("../utils/AppError");
const { toIsoDate } = require("../utils/dates");

async function listNotifications(req, res, next) {
  try {
    const conditions = ["n.dorm_id = ?", "n.user_id = ?"];
    const parameters = [req.user.dormId, req.user.id];
    if (req.query.unread === true) {
      conditions.push("n.is_read = 0");
    }

    const [rows] = await db.execute(
      `SELECT n.id, n.request_id, n.type, n.text, n.is_read, n.created_at
       FROM notifications n
       JOIN requests r ON r.id = n.request_id AND r.dorm_id = n.dorm_id
       WHERE r.deleted_at IS NULL AND ${conditions.join(" AND ")}
       ORDER BY n.created_at DESC, n.id DESC`,
      parameters
    );

    return res.json({
      data: rows.map((row) => ({
        id: row.id,
        requestId: row.request_id,
        type: row.type,
        text: row.text,
        read: Boolean(row.is_read),
        createdAt: toIsoDate(row.created_at)
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT n.id
       FROM notifications n
       JOIN requests r ON r.id = n.request_id AND r.dorm_id = n.dorm_id
       WHERE n.id = ? AND n.dorm_id = ? AND n.user_id = ? AND r.deleted_at IS NULL
       LIMIT 1`,
      [req.params.id, req.user.dormId, req.user.id]
    );
    if (rows.length === 0) {
      throw new AppError(404, "NOT_FOUND", "Notification not found.");
    }

    await db.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND dorm_id = ? AND user_id = ?",
      [req.params.id, req.user.dormId, req.user.id]
    );

    return res.json({ id: Number(req.params.id), read: true });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listNotifications, markNotificationRead };
