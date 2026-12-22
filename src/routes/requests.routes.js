const express = require("express");
const pool = require("../config/db");
const { auth, requireRole } = require("../middleware/auth");
const { ValidationError } = require("../utils/errors");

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

router.post("/", auth, requireRole("student"), async (req, res, next) => {
  const connection = await pool.getConnection();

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
      throw new ValidationError("Invalid request data.", fields);
    }

    await connection.beginTransaction();

    const [requestResult] = await connection.execute(
      `INSERT INTO requests
       (student_id, room_number, problem_type, description)
       VALUES (?, ?, ?, ?)`,
      [req.user.id, roomNumber, problemType, description]
    );

    const requestId = requestResult.insertId;

    await connection.execute(
      `INSERT INTO status_history
       (request_id, old_status, status, changed_by)
       VALUES (?, NULL, 'Submitted', ?)`,
      [requestId, req.user.id]
    );

    await connection.commit();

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
    next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
