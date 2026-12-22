const express = require("express");
const pool = require("../config/db");
const { auth } = require("../middleware/auth");
const {
  ValidationError,
  NotFoundError
} = require("../utils/errors");

const router = express.Router();

function utcIso(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return value.toISOString();
  }

  const date = new Date(`${String(value).replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

router.get("/", auth, async (req, res, next) => {
  try {
    if (req.query.unread !== undefined &&
        !["true", "false"].includes(String(req.query.unread))) {
      throw new ValidationError(
        "Unread must be true or false.",
        { unread: "Must be true or false" }
      );
    }

    const conditions = ["user_id = ?"];
    const parameters = [req.user.id];

    if (String(req.query.unread) === "true") {
      conditions.push("is_read = 0");
    }

    const [rows] = await pool.execute(
      `SELECT id, request_id, type, text, is_read, created_at
       FROM notifications
       WHERE ${conditions.join(" AND ")}
       ORDER BY created_at DESC, id DESC`,
      parameters
    );

    res.json({
      data: rows.map(notification => ({
        id: notification.id,
        requestId: notification.request_id,
        type: notification.type,
        text: notification.text,
        read: Boolean(notification.is_read),
        createdAt: utcIso(notification.created_at)
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/read", auth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Notification id must be a number.");
    }

    const notificationId = Number(req.params.id);
    const [rows] = await pool.execute(
      `SELECT id
       FROM notifications
       WHERE id = ? AND user_id = ?
       LIMIT 1`,
      [notificationId, req.user.id]
    );

    if (!rows[0]) {
      throw new NotFoundError("Notification not found.");
    }

    await pool.execute(
      "UPDATE notifications SET is_read = 1 WHERE id = ?",
      [notificationId]
    );

    res.json({ id: notificationId, read: true });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
