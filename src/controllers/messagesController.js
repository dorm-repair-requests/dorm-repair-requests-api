const db = require("../config/db");
const getAccessibleRequest = require("../services/requestAccess");
const { messageRecipientIds } = require("../services/messageWorkflow");
const { insertNotification } = require("../services/systemSettings");
const { toIsoDate } = require("../utils/dates");
const { requestCode } = require("../utils/requestCode");

function shapeMessage(row) {
  return {
    id: row.id,
    requestId: row.request_id,
    sender: {
      id: row.sender_id,
      name: row.sender_name,
      role: row.sender_role
    },
    text: row.text,
    createdAt: toIsoDate(row.created_at)
  };
}

async function listMessages(req, res, next) {
  try {
    await getAccessibleRequest(db, req.params.id, req.user);
    const after = req.query.after === undefined ? 0 : req.query.after;
    const [rows] = await db.execute(
      `SELECT m.id, m.request_id, m.sender_id, u.name AS sender_name,
              u.role AS sender_role, m.text, m.created_at
       FROM messages m
       JOIN requests request ON request.id = m.request_id
       JOIN users u ON u.id = m.sender_id AND u.dorm_id = request.dorm_id
       WHERE request.dorm_id = ? AND m.request_id = ? AND m.id > ?
       ORDER BY m.id ASC`,
      [req.user.dormId, req.params.id, after]
    );

    return res.json({ data: rows.map(shapeMessage) });
  } catch (error) {
    return next(error);
  }
}

async function createMessage(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const request = await getAccessibleRequest(connection, req.params.id, req.user, true);
    const [result] = await connection.execute(
      "INSERT INTO messages (request_id, sender_id, text) VALUES (?, ?, ?)",
      [req.params.id, req.user.id, req.body.text]
    );
    let managerIds = [];
    if (req.user.role === "student") {
      const [managerRows] = await connection.execute(
        "SELECT id FROM users WHERE dorm_id = ? AND role = 'manager'",
        [req.user.dormId]
      );
      managerIds = managerRows.map((row) => row.id);
    }
    const recipients = messageRecipientIds(req.user, request, managerIds);
    const notificationText = `New message from ${req.user.name} on request ${requestCode(request.id)}.`;

    for (const recipientId of recipients) {
      await insertNotification(
        connection,
        req.user.dormId,
        recipientId,
        req.params.id,
        "new_message",
        notificationText
      );
    }

    const [rows] = await connection.execute(
      `SELECT m.id, m.request_id, m.sender_id, u.name AS sender_name,
              u.role AS sender_role, m.text, m.created_at
       FROM messages m
       JOIN requests request ON request.id = m.request_id
       JOIN users u ON u.id = m.sender_id AND u.dorm_id = request.dorm_id
       WHERE m.id = ? AND m.request_id = ? AND request.dorm_id = ?
       LIMIT 1`,
      [result.insertId, req.params.id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;

    return res.status(201).json(shapeMessage(rows[0]));
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back chat message:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

module.exports = { listMessages, createMessage };
