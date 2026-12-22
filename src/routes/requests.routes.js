const express = require("express");
const fs = require("fs");
const pool = require("../config/db");
const { auth, requireRole } = require("../middleware/auth");
const { upload, verifyImage } = require("../middleware/upload");
const {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  ConflictError
} = require("../utils/errors");

const router = express.Router();

function requestCode(id) {
  return `DF-${String(id).padStart(4, "0")}`;
}

function utcIso(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return value.toISOString();
  }

  const date = new Date(`${String(value).replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function positiveInteger(value, defaultValue) {
  if (value === undefined) return defaultValue;
  if (!/^\\d+$/.test(String(value))) return null;

  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

function listItem(row) {
  return {
    id: row.id,
    code: requestCode(row.id),
    roomNumber: row.room_number,
    problemType: row.problem_type,
    priority: row.priority,
    status: row.status,
    technician: row.technician_id
      ? { id: row.technician_id, name: row.technician_name }
      : null,
    estimatedTime: utcIso(row.estimated_time),
    createdAt: utcIso(row.created_at),
    updatedAt: utcIso(row.updated_at)
  };
}

async function fullRequest(id) {
  const [requestRows] = await pool.execute(
    `SELECT r.*, s.name AS student_name,
            t.name AS technician_name
     FROM requests r
     JOIN users s ON s.id = r.student_id
     LEFT JOIN users t ON t.id = r.technician_id
     WHERE r.id = ?
     LIMIT 1`,
    [id]
  );

  const request = requestRows[0];
  if (!request) return null;

  const [historyRows] = await pool.execute(
    `SELECT h.status, h.changed_at, u.name AS changed_by
     FROM status_history h
     JOIN users u ON u.id = h.changed_by
     WHERE h.request_id = ?
     ORDER BY h.changed_at ASC, h.id ASC`,
    [request.id]
  );

  return {
    ...listItem(request),
    student: {
      id: request.student_id,
      name: request.student_name
    },
    description: request.description,
    photoUrl: request.photo_path ? `/uploads/${request.photo_path}` : null,
    confirmedByStudent: Boolean(request.confirmed_by_student),
    rating: request.rating,
    history: historyRows.map(history => ({
      status: history.status,
      changedBy: history.changed_by,
      changedAt: utcIso(history.changed_at)
    }))
  };
}

router.get("/", auth, async (req, res, next) => {
  try {
    const fields = {};
    const status = req.query.status;
    const priority = req.query.priority;
    const problemType = req.query.problemType;

    if (status !== undefined &&
        !["Submitted", "Assigned", "In progress", "Done"].includes(status)) {
      fields.status = "Invalid status";
    }
    if (priority !== undefined &&
        !["normal", "urgent"].includes(priority)) {
      fields.priority = "Must be normal or urgent";
    }
    if (problemType !== undefined &&
        !["plumbing", "electrical"].includes(problemType)) {
      fields.problemType = "Must be plumbing or electrical";
    }

    let page = positiveInteger(req.query.page, 1);
    let limit = positiveInteger(req.query.limit, 20);

    if (page === null) fields.page = "Positive integer";
    if (limit === null) fields.limit = "Positive integer";

    if (Object.keys(fields).length > 0) {
      throw new ValidationError("Invalid request query.", fields);
    }

    if (limit > 100) limit = 100;

    const conditions = [];
    const parameters = [];

    if (req.user.role === "student") {
      conditions.push("r.student_id = ?");
      parameters.push(req.user.id);
    }

    if (status !== undefined) {
      conditions.push("r.status = ?");
      parameters.push(status);
    }
    if (priority !== undefined) {
      conditions.push("r.priority = ?");
      parameters.push(priority);
    }
    if (problemType !== undefined) {
      conditions.push("r.problem_type = ?");
      parameters.push(problemType);
    }

    if (req.query.q !== undefined) {
      const query = String(req.query.q).trim();

      if (query) {
        const requestCodeMatch =
          query.match(/^DF-(\d+)$/i) ||
          query.match(/^(\d+)$/);

        conditions.push(
          "(r.room_number LIKE ? OR r.problem_type LIKE ? OR r.id = ?)"
        );
        parameters.push(
          `%${query}%`,
          `%${query}%`,
          requestCodeMatch ? Number(requestCodeMatch[1]) : -1
        );
      }
    }

    const where = conditions.length > 0
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM requests r
       ${where}`,
      parameters
    );

    const [rows] = await pool.execute(
      `SELECT r.id, r.room_number, r.problem_type, r.priority, r.status,
              r.technician_id, t.name AS technician_name,
              r.estimated_time, r.created_at, r.updated_at
       FROM requests r
       LEFT JOIN users t ON t.id = r.technician_id
       ${where}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT ? OFFSET ?`,
      [...parameters, limit, (page - 1) * limit]
    );

    res.json({
      data: rows.map(listItem),
      page,
      limit,
      total: countRows[0].total
    });
  } catch (error) {
    next(error);
  }
});

router.get("/open", auth, requireRole("manager", "technician"), async (req, res, next) => {
  try {
    const conditions = ["r.status <> 'Done'"];
    const parameters = [];

    if (req.user.role === "technician") {
      conditions.push("r.technician_id = ?");
      parameters.push(req.user.id);
    }

    const [rows] = await pool.execute(
      `SELECT r.id, r.room_number, r.problem_type, r.priority, r.status,
              r.technician_id, t.name AS technician_name,
              r.estimated_time, r.created_at, r.updated_at
       FROM requests r
       LEFT JOIN users t ON t.id = r.technician_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY CASE r.priority WHEN 'urgent' THEN 0 ELSE 1 END,
                r.created_at ASC,
                r.id ASC`,
      parameters
    );

    res.json({
      data: rows.map(listItem),
      page: 1,
      limit: rows.length,
      total: rows.length
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", auth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const [requestRows] = await pool.execute(
      "SELECT student_id FROM requests WHERE id = ? LIMIT 1",
      [Number(req.params.id)]
    );
    const requestRow = requestRows[0];

    if (!requestRow) throw new NotFoundError("Request not found.");
    if (req.user.role === "student" && requestRow.student_id !== req.user.id) {
      throw new ForbiddenError("Forbidden.");
    }

    res.json(await fullRequest(Number(req.params.id)));
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/priority", auth, requireRole("manager"), async (req, res, next) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    if (!["normal", "urgent"].includes(req.body.priority)) {
      throw new ValidationError(
        "Priority must be normal or urgent.",
        { priority: "Must be normal or urgent" }
      );
    }

    const requestId = Number(req.params.id);
    const [requestRows] = await pool.execute(
      "SELECT id FROM requests WHERE id = ? LIMIT 1",
      [requestId]
    );

    if (!requestRows[0]) {
      throw new NotFoundError("Request not found.");
    }

    await pool.execute(
      `UPDATE requests
       SET priority = ?, updated_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [req.body.priority, requestId]
    );

    res.json(await fullRequest(requestId));
  } catch (error) {
    next(error);
  }
});

router.patch("/:id/assign", auth, requireRole("manager"), async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const technicianId = Number(req.body.technicianId);
    const estimatedTime = typeof req.body.estimatedTime === "string"
      ? req.body.estimatedTime.trim()
      : "";
    const fields = {};

    if (!Number.isInteger(technicianId) || technicianId < 1) {
      fields.technicianId = "Required";
    }

    const estimatedDate = new Date(estimatedTime);
    if (!estimatedTime || Number.isNaN(estimatedDate.getTime())) {
      fields.estimatedTime = "Valid ISO 8601 date required";
    }

    if (Object.keys(fields).length > 0) {
      throw new ValidationError("Invalid assignment.", fields);
    }

    await connection.beginTransaction();

    const [technicianRows] = await connection.execute(
      "SELECT id FROM users WHERE id = ? AND role = 'technician' LIMIT 1",
      [technicianId]
    );

    if (!technicianRows[0]) {
      throw new ValidationError(
        "Technician does not exist.",
        { technicianId: "Must be a technician" }
      );
    }

    const [requestRows] = await connection.execute(
      "SELECT * FROM requests WHERE id = ? LIMIT 1 FOR UPDATE",
      [Number(req.params.id)]
    );
    const request = requestRows[0];

    if (!request) {
      throw new NotFoundError("Request not found.");
    }
    if (request.status === "Done") {
      throw new ConflictError("A Done request cannot be assigned.");
    }

    const status = request.status === "Submitted"
      ? "Assigned"
      : request.status;

    await connection.execute(
      `UPDATE requests
       SET technician_id = ?, estimated_time = ?, status = ?,
           updated_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [technicianId, estimatedDate, status, request.id]
    );

    if (request.status === "Submitted") {
      await connection.execute(
        `INSERT INTO status_history
         (request_id, old_status, status, changed_by)
         VALUES (?, 'Submitted', 'Assigned', ?)`,
        [request.id, req.user.id]
      );

      await connection.execute(
        `INSERT INTO notifications
         (user_id, request_id, type, text)
         VALUES (?, ?, 'assigned', ?)`,
        [
          request.student_id,
          request.id,
          `A technician was assigned to your request ${requestCode(request.id)}.`
        ]
      );
    }

    await connection.commit();
    res.json(await fullRequest(request.id));
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.patch("/:id/status", auth, requireRole("manager", "technician"), async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const nextStatus = req.body.status;
    await connection.beginTransaction();

    const [requestRows] = await connection.execute(
      "SELECT * FROM requests WHERE id = ? LIMIT 1 FOR UPDATE",
      [Number(req.params.id)]
    );
    const request = requestRows[0];

    if (!request) {
      throw new NotFoundError("Request not found.");
    }

    if (req.user.role === "technician" &&
        request.technician_id !== req.user.id) {
      throw new ForbiddenError(
        "You are not assigned to this request."
      );
    }

    const allowedTransition =
      (request.status === "Assigned" && nextStatus === "In progress") ||
      (request.status === "In progress" && nextStatus === "Done");

    if (!allowedTransition) {
      throw new ConflictError("Invalid transition.");
    }

    await connection.execute(
      `UPDATE requests
       SET status = ?, updated_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [nextStatus, request.id]
    );

    await connection.execute(
      `INSERT INTO status_history
       (request_id, old_status, status, changed_by)
       VALUES (?, ?, ?, ?)`,
      [request.id, request.status, nextStatus, req.user.id]
    );

    await connection.execute(
      `INSERT INTO notifications
       (user_id, request_id, type, text)
       VALUES (?, ?, 'status_changed', ?)`,
      [
        request.student_id,
        request.id,
        `Your request ${requestCode(request.id)} is now ${nextStatus}.`
      ]
    );

    await connection.commit();
    res.json(await fullRequest(request.id));
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.post("/:id/confirm", auth, requireRole("student"), async (req, res, next) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const requestId = Number(req.params.id);
    const [requestRows] = await pool.execute(
      "SELECT id, student_id, status FROM requests WHERE id = ? LIMIT 1",
      [requestId]
    );
    const request = requestRows[0];

    if (!request) {
      throw new NotFoundError("Request not found.");
    }
    if (request.student_id !== req.user.id) {
      throw new ForbiddenError("Forbidden.");
    }
    if (request.status !== "Done") {
      throw new ConflictError(
        "The request must be Done before confirmation."
      );
    }

    await pool.execute(
      `UPDATE requests
       SET confirmed_by_student = 1, updated_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [requestId]
    );

    res.json(await fullRequest(requestId));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/rating", auth, requireRole("student"), async (req, res, next) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const rating = req.body.rating;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new ValidationError(
        "Rating must be a whole number from 1 to 5.",
        { rating: "Must be 1 to 5" }
      );
    }

    const requestId = Number(req.params.id);
    const [requestRows] = await pool.execute(
      "SELECT id, student_id, confirmed_by_student FROM requests WHERE id = ? LIMIT 1",
      [requestId]
    );
    const request = requestRows[0];

    if (!request) {
      throw new NotFoundError("Request not found.");
    }
    if (request.student_id !== req.user.id) {
      throw new ForbiddenError("Forbidden.");
    }
    if (!request.confirmed_by_student) {
      throw new ConflictError(
        "The request must be confirmed before rating."
      );
    }

    await pool.execute(
      `UPDATE requests
       SET rating = ?, updated_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [rating, requestId]
    );

    res.json(await fullRequest(requestId));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/reopen", auth, requireRole("student"), async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const reason = typeof req.body.reason === "string"
      ? req.body.reason.trim()
      : "";

    if (reason.length > 500) {
      throw new ValidationError(
        "Reason must be 500 characters or less.",
        { reason: "Maximum 500 characters" }
      );
    }

    await connection.beginTransaction();

    const [requestRows] = await connection.execute(
      "SELECT * FROM requests WHERE id = ? LIMIT 1 FOR UPDATE",
      [Number(req.params.id)]
    );
    const request = requestRows[0];

    if (!request) {
      throw new NotFoundError("Request not found.");
    }
    if (request.student_id !== req.user.id) {
      throw new ForbiddenError("Forbidden.");
    }
    if (request.status !== "Done") {
      throw new ConflictError(
        "The request must be Done before reopening."
      );
    }

    await connection.execute(
      `UPDATE requests
       SET status = 'Assigned',
           confirmed_by_student = 0,
           rating = NULL,
           updated_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [request.id]
    );

    await connection.execute(
      `INSERT INTO status_history
       (request_id, old_status, status, changed_by, note)
       VALUES (?, 'Done', 'Assigned', ?, ?)`,
      [request.id, req.user.id, reason || null]
    );

    if (request.technician_id) {
      await connection.execute(
        `INSERT INTO notifications
         (user_id, request_id, type, text)
         VALUES (?, ?, 'reopened', ?)`,
        [
          request.technician_id,
          request.id,
          `Request ${requestCode(request.id)} was reopened.`
        ]
      );
    }

    const [managers] = await connection.execute(
      "SELECT id FROM users WHERE role = 'manager'"
    );

    for (const manager of managers) {
      await connection.execute(
        `INSERT INTO notifications
         (user_id, request_id, type, text)
         VALUES (?, ?, 'reopened', ?)`,
        [
          manager.id,
          request.id,
          `Request ${requestCode(request.id)} was reopened.`
        ]
      );
    }

    await connection.commit();
    res.json(await fullRequest(request.id));
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

async function requireMessageAccess(requestId, user) {
  const [requestRows] = await pool.execute(
    "SELECT id, student_id, technician_id FROM requests WHERE id = ? LIMIT 1",
    [requestId]
  );
  const request = requestRows[0];

  if (!request) {
    throw new NotFoundError("Request not found.");
  }
  if (user.role === "student" && request.student_id !== user.id) {
    throw new ForbiddenError("Forbidden.");
  }

  return request;
}

router.get("/:id/messages", auth, async (req, res, next) => {
  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const requestId = Number(req.params.id);
    await requireMessageAccess(requestId, req.user);

    let after;
    if (req.query.after !== undefined) {
      if (!/^\d+$/.test(String(req.query.after))) {
        throw new ValidationError("after must be a message id.");
      }
      after = Number(req.query.after);
    }

    const conditions = ["m.request_id = ?"];
    const parameters = [requestId];

    if (after !== undefined) {
      conditions.push("m.id > ?");
      parameters.push(after);
    }

    const [rows] = await pool.execute(
      `SELECT m.id, m.request_id, m.sender_id, m.text, m.created_at,
              u.name AS sender_name, u.role AS sender_role
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY m.id ASC`,
      parameters
    );

    res.json({
      data: rows.map(message => ({
        id: message.id,
        requestId: message.request_id,
        sender: {
          id: message.sender_id,
          name: message.sender_name,
          role: message.sender_role
        },
        text: message.text,
        createdAt: utcIso(message.created_at)
      }))
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/messages", auth, async (req, res, next) => {
  const connection = await pool.getConnection();

  try {
    if (!/^\d+$/.test(String(req.params.id))) {
      throw new ValidationError("Request id must be a number.");
    }

    const text = typeof req.body.text === "string"
      ? req.body.text.trim()
      : "";

    if (text.length < 1 || text.length > 500) {
      throw new ValidationError(
        "Message must be 1 to 500 characters.",
        { text: "Must be 1 to 500 characters" }
      );
    }

    const requestId = Number(req.params.id);
    const request = await requireMessageAccess(requestId, req.user);

    await connection.beginTransaction();

    const [messageResult] = await connection.execute(
      `INSERT INTO messages (request_id, sender_id, text)
       VALUES (?, ?, ?)`,
      [requestId, req.user.id, text]
    );

    if (req.user.role === "student") {
      if (request.technician_id) {
        await connection.execute(
          `INSERT INTO notifications
           (user_id, request_id, type, text)
           VALUES (?, ?, 'new_message', ?)`,
          [
            request.technician_id,
            requestId,
            `New message on request ${requestCode(requestId)}.`
          ]
        );
      }

      const [managers] = await connection.execute(
        "SELECT id FROM users WHERE role = 'manager'"
      );

      for (const manager of managers) {
        await connection.execute(
          `INSERT INTO notifications
           (user_id, request_id, type, text)
           VALUES (?, ?, 'new_message', ?)`,
          [
            manager.id,
            requestId,
            `New message on request ${requestCode(requestId)}.`
          ]
        );
      }
    } else {
      await connection.execute(
        `INSERT INTO notifications
         (user_id, request_id, type, text)
         VALUES (?, ?, 'new_message', ?)`,
        [
          request.student_id,
          requestId,
          `New message on your request ${requestCode(requestId)}.`
        ]
      );
    }

    await connection.commit();

    const [messageRows] = await pool.execute(
      `SELECT m.id, m.request_id, m.sender_id, m.text, m.created_at,
              u.name AS sender_name, u.role AS sender_role
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.id = ?
       LIMIT 1`,
      [messageResult.insertId]
    );
    const message = messageRows[0];

    res.status(201).json({
      id: message.id,
      requestId: message.request_id,
      sender: {
        id: message.sender_id,
        name: message.sender_name,
        role: message.sender_role
      },
      text: message.text,
      createdAt: utcIso(message.created_at)
    });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally {
    connection.release();
  }
});

router.post("/", auth, requireRole("student"), upload.single("photo"), verifyImage, async (req, res, next) => {
  const connection = await pool.getConnection();
  let committed = false;

  try {
    const roomNumber = typeof req.body.roomNumber === "string"
      ? req.body.roomNumber.trim()
      : "";
    const problemType = typeof req.body.problemType === "string"
      ? req.body.problemType.trim()
      : "";
    const description = typeof req.body.description === "string"
      ? req.body.description.trim()
      : "";
    const fields = {};

    if (!roomNumber) fields.roomNumber = "Required";
    if (!["plumbing", "electrical"].includes(problemType)) {
      fields.problemType = "Must be plumbing or electrical";
    }
    if (description.length < 5 || description.length > 1000) {
      fields.description = "Must be 5 to 1000 characters";
    }

    if (Object.keys(fields).length > 0) {
      if (req.file) fs.unlinkSync(req.file.path);
      throw new ValidationError("Invalid request data.", fields);
    }

    await connection.beginTransaction();

    const [requestResult] = await connection.execute(
      `INSERT INTO requests
       (student_id, room_number, problem_type, description, photo_path)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.user.id,
        roomNumber,
        problemType,
        description,
        req.file ? req.file.filename : null
      ]
    );

    const requestId = requestResult.insertId;

    await connection.execute(
      `INSERT INTO status_history
       (request_id, old_status, status, changed_by)
       VALUES (?, NULL, 'Submitted', ?)`,
      [requestId, req.user.id]
    );

    await connection.commit();
    committed = true;

    const [rows] = await pool.execute(
      `SELECT id, room_number, problem_type, description, photo_path,
              priority, status, technician_id, estimated_time, created_at
       FROM requests
       WHERE id = ?
       LIMIT 1`,
      [requestId]
    );

    const request = rows[0];

    res.status(201).json({
      id: request.id,
      code: requestCode(request.id),
      roomNumber: request.room_number,
      problemType: request.problem_type,
      description: request.description,
      photoUrl: request.photo_path ? `/uploads/${request.photo_path}` : null,
      priority: request.priority,
      status: request.status,
      technician: null,
      estimatedTime: utcIso(request.estimated_time),
      createdAt: utcIso(request.created_at)
    });
  } catch (error) {
    await connection.rollback();
    if (req.file && !committed) {
      try {
        fs.unlinkSync(req.file.path);
      } catch {
        // File may already have been removed.
      }
    }
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
