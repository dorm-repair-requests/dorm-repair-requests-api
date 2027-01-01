const bcrypt = require("bcryptjs");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");
const { assertAccountLimit } = require("../services/accountLimits");

const profilePhotoDir = path.join(config.uploadDir, "profile-photos");

function accountData(row) {
  const data = {
    id: row.id,
    name: row.name,
    login: row.login,
    role: row.role,
    roomNumber: row.room_number,
    phoneNumber: row.phone_number || null,
    profilePhotoUrl: row.profile_photo_file ? `/api/users/${row.id}/photo` : null,
    active: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    createdAt: row.created_at
  };
  if (row.role === "technician") {
    data.activeRequestCount = Number(row.active_request_count || 0);
    data.availability = data.activeRequestCount > 0 ? "busy" : "free";
  }
  return data;
}

async function listUsers(req, res, next) {
  try {
    const role = req.query.role;
    const parameters = [req.user.dormId];
    let where = "users.dorm_id = ? AND users.role IN ('student', 'technician', 'manager')";
    if (role) {
      where = role === "manager"
        ? "users.dorm_id = ? AND users.role = ?"
        : "users.dorm_id = ? AND users.role = ? AND users.is_active = 1";
      parameters.push(role);
    }
    const [rows] = await db.execute(
      `SELECT users.id, users.name, users.login, users.role, users.room_number,
              users.phone_number, users.profile_photo_file, users.is_active,
              users.must_change_password, users.created_at,
              (SELECT COUNT(*)
               FROM requests active_request
               WHERE active_request.technician_id = users.id
                 AND active_request.dorm_id = users.dorm_id
                 AND active_request.deleted_at IS NULL
                 AND active_request.status <> 'Done') AS active_request_count
       FROM users
       WHERE ${where}
       ORDER BY users.role ASC, users.name ASC, users.id ASC`,
      parameters
    );
    return res.json({ data: rows.map(accountData) });
  } catch (error) {
    return next(error);
  }
}

async function createUser(req, res, next) {
  let connection;
  let transactionStarted = false;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    await assertAccountLimit(connection, req.user.dormId, req.body.role);
    const passwordHash = await bcrypt.hash(req.body.temporaryPassword, 10);
    const [result] = await connection.execute(
      `INSERT INTO users
         (dorm_id, name, login, password_hash, role, room_number, phone_number, is_active, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`,
      [
        req.user.dormId,
        req.body.name.trim(),
        req.body.login.trim(),
        passwordHash,
        req.body.role,
        req.body.role === "student" ? req.body.roomNumber.trim() : null,
        req.body.phoneNumber ? req.body.phoneNumber.trim() : null
      ]
    );
    const [rows] = await connection.execute(
      `SELECT id, name, login, role, room_number, phone_number, is_active,
              must_change_password, created_at
       FROM users WHERE dorm_id = ? AND id = ? LIMIT 1`,
      [req.user.dormId, result.insertId]
    );
    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({ data: accountData(rows[0]) });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back account creation:", rollbackError.message);
      }
    }
    if (error.code === "ER_DUP_ENTRY") {
      return next(new AppError(409, "LOGIN_ALREADY_EXISTS", "That login name is already in use.", {
        login: "Choose a different login name."
      }));
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function updateUser(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT role FROM users
       WHERE dorm_id = ? AND id = ? AND role IN ('student', 'technician') LIMIT 1`,
      [req.user.dormId, req.params.id]
    );
    if (!rows[0]) {
      throw new AppError(404, "NOT_FOUND", "Student or technician account not found.");
    }
    if (
      rows[0].role === "student"
      && (
        typeof req.body.roomNumber !== "string"
        || !req.body.roomNumber.trim()
        || req.body.roomNumber.trim().length > 20
      )
    ) {
      return next(new AppError(400, "VALIDATION_ERROR", "Enter a valid room number.", {
        roomNumber: "Enter a room number up to 20 characters."
      }));
    }
    await db.execute(
      `UPDATE users SET name = ?, login = ?, room_number = ?, phone_number = ?
      WHERE id = ? AND dorm_id = ? AND role IN ('student', 'technician')`,
      [
        req.body.name.trim(),
        req.body.login.trim(),
        rows[0].role === "student" ? req.body.roomNumber.trim() : null,
        req.body.phoneNumber ? req.body.phoneNumber.trim() : null,
        req.params.id,
        req.user.dormId
      ]
    );
    const [updatedRows] = await db.execute(
      `SELECT id, name, login, role, room_number, phone_number, profile_photo_file, is_active,
              must_change_password, created_at
       FROM users WHERE dorm_id = ? AND id = ? LIMIT 1`,
      [req.user.dormId, req.params.id]
    );
    return res.json({ data: accountData(updatedRows[0]) });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return next(new AppError(409, "LOGIN_ALREADY_EXISTS", "That login name is already in use.", {
        login: "Choose a different login name."
      }));
    }
    return next(error);
  }
}

function profileChangeData(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.requested_name,
    roomNumber: row.requested_room_number,
    phoneNumber: row.requested_phone_number,
    status: row.status,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at
  };
}

async function getMyProfileChange(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT id, user_id, requested_name, requested_room_number,
              requested_phone_number, status, created_at, reviewed_at
       FROM profile_change_requests
       WHERE user_id = ? AND EXISTS (
         SELECT 1 FROM users WHERE id = profile_change_requests.user_id AND dorm_id = ?
       )
       ORDER BY id DESC
       LIMIT 1`,
      [req.user.id, req.user.dormId]
    );
    return res.json({ data: rows[0] ? profileChangeData(rows[0]) : null });
  } catch (error) {
    return next(error);
  }
}

async function submitMyProfileChange(req, res, next) {
  let connection;
  let transactionStarted = false;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;

    const [users] = await connection.execute(
      "SELECT id, role FROM users WHERE id = ? AND dorm_id = ? FOR UPDATE",
      [req.user.id, req.user.dormId]
    );
    if (!users[0] || users[0].role !== "student") {
      throw new AppError(403, "FORBIDDEN", "Only students can request profile changes.");
    }

    const [pendingRows] = await connection.execute(
      `SELECT id FROM profile_change_requests
      WHERE user_id = ? AND status = 'pending'
       ORDER BY id DESC
       LIMIT 1
       FOR UPDATE`,
      [req.user.id]
    );
    const values = [
      req.body.name.trim(),
      req.body.roomNumber.trim(),
      req.body.phoneNumber && req.body.phoneNumber.trim()
        ? req.body.phoneNumber.trim()
        : null
    ];
    let requestId;
    if (pendingRows[0]) {
      requestId = pendingRows[0].id;
      await connection.execute(
        `UPDATE profile_change_requests
         SET requested_name = ?, requested_room_number = ?,
             requested_phone_number = ?, created_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = 'pending'`,
        [...values, requestId]
      );
    } else {
      const [result] = await connection.execute(
        `INSERT INTO profile_change_requests
           (user_id, requested_name, requested_room_number, requested_phone_number)
         VALUES (?, ?, ?, ?)`,
        [req.user.id, ...values]
      );
      requestId = result.insertId;
    }

    const [requestRows] = await connection.execute(
      `SELECT id, user_id, requested_name, requested_room_number,
              requested_phone_number, status, created_at, reviewed_at
       FROM profile_change_requests
       WHERE id = ? LIMIT 1`,
      [requestId]
    );
    await connection.commit();
    transactionStarted = false;
    return res.json({ data: profileChangeData(requestRows[0]) });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back a profile change request:", rollbackError.message);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listProfileChangeRequests(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT change_request.id, change_request.user_id,
              change_request.requested_name, change_request.requested_room_number,
              change_request.requested_phone_number, change_request.status,
              change_request.created_at, change_request.reviewed_at,
              student.name AS current_name, student.room_number AS current_room_number,
              student.phone_number AS current_phone_number, student.login,
              student.role AS user_role, student.is_active AS user_is_active,
              student.must_change_password AS user_must_change_password,
              student.profile_photo_file AS user_profile_photo_file,
              student.created_at AS user_created_at
       FROM profile_change_requests AS change_request
       JOIN users AS student ON student.id = change_request.user_id
       WHERE student.dorm_id = ? AND change_request.status = 'pending'
       ORDER BY change_request.created_at ASC, change_request.id ASC`,
      [req.user.dormId]
    );
    return res.json({
      data: rows.map((row) => ({
        ...profileChangeData(row),
        login: row.login,
        currentName: row.current_name,
        currentRoomNumber: row.current_room_number,
        currentPhoneNumber: row.current_phone_number,
        profilePhotoUrl: row.user_profile_photo_file ? `/api/users/${row.user_id}/photo` : null,
        role: row.user_role,
        active: Boolean(row.user_is_active),
        mustChangePassword: Boolean(row.user_must_change_password),
        accountCreatedAt: row.user_created_at
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function reviewProfileChange(req, res, next) {
  let connection;
  let transactionStarted = false;
  try {
    const [requestUsers] = await db.execute(
      `SELECT change_request.user_id
       FROM profile_change_requests change_request
       JOIN users student ON student.id = change_request.user_id
       WHERE change_request.id = ? AND student.dorm_id = ?
       LIMIT 1`,
      [req.params.id, req.user.dormId]
    );
    if (!requestUsers[0]) {
      return next(new AppError(404, "NOT_FOUND", "Profile change request not found."));
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    await connection.execute(
      "SELECT id FROM users WHERE id = ? AND dorm_id = ? FOR UPDATE",
      [requestUsers[0].user_id, req.user.dormId]
    );
    const [requests] = await connection.execute(
      `SELECT id, user_id, requested_name, requested_room_number,
              requested_phone_number, status
       FROM profile_change_requests
       WHERE id = ? AND user_id = ?
         AND EXISTS (
           SELECT 1 FROM users WHERE id = profile_change_requests.user_id AND dorm_id = ?
         )
       FOR UPDATE`,
      [req.params.id, requestUsers[0].user_id, req.user.dormId]
    );
    if (!requests[0]) {
      throw new AppError(404, "NOT_FOUND", "Profile change request not found.");
    }
    if (requests[0].status !== "pending") {
      throw new AppError(409, "PROFILE_CHANGE_ALREADY_REVIEWED", "This profile change was already reviewed.");
    }

    const status = req.body.decision === "approve" ? "approved" : "rejected";
    if (status === "approved") {
      await connection.execute(
        `UPDATE users
         SET name = ?, room_number = ?, phone_number = ?
         WHERE id = ? AND dorm_id = ? AND role = 'student'`,
        [
          requests[0].requested_name,
          requests[0].requested_room_number,
          requests[0].requested_phone_number,
          requests[0].user_id,
          req.user.dormId
        ]
      );
    }
    await connection.execute(
      `UPDATE profile_change_requests
       SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'pending' AND EXISTS (
         SELECT 1 FROM users WHERE id = profile_change_requests.user_id AND dorm_id = ?
       )`,
      [status, req.user.id, requests[0].id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;
    return res.json({ data: { id: requests[0].id, status } });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back a profile change review:", rollbackError.message);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function setUserStatus(req, res, next) {
  let connection;
  let transactionStarted = false;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT id FROM users
       WHERE id = ? AND dorm_id = ? AND role IN ('student', 'technician') LIMIT 1`,
      [req.params.id, req.user.dormId]
    );
    if (!rows[0]) {
      throw new AppError(404, "NOT_FOUND", "Student or technician account not found.");
    }
    if (req.body.active) {
      const [activeRows] = await connection.execute(
        "SELECT role, is_active FROM users WHERE id = ? AND dorm_id = ? LIMIT 1",
        [req.params.id, req.user.dormId]
      );
      if (activeRows[0] && !activeRows[0].is_active) {
        await assertAccountLimit(connection, req.user.dormId, activeRows[0].role);
      }
    }
    await connection.execute(
      `UPDATE users
       SET is_active = ?
       WHERE id = ? AND dorm_id = ? AND role IN ('student', 'technician')`,
      [req.body.active ? 1 : 0, req.params.id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;
    return res.json({ id: Number(req.params.id), active: req.body.active });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back account status change:", rollbackError.message);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function resetTemporaryPassword(req, res, next) {
  try {
    const passwordHash = await bcrypt.hash(req.body.temporaryPassword, 10);
    const [result] = await db.execute(
      `UPDATE users
       SET password_hash = ?, must_change_password = 1
       WHERE id = ? AND dorm_id = ? AND role IN ('student', 'technician') AND is_active = 1`,
      [passwordHash, req.params.id, req.user.dormId]
    );
    if (result.affectedRows === 0) {
      return next(new AppError(404, "NOT_FOUND", "Active student or technician account not found."));
    }
    return res.json({ id: Number(req.params.id), mustChangePassword: true });
  } catch (error) {
    return next(error);
  }
}

async function getProfilePhoto(req, res, next) {
  return sendProfilePhoto(req.user.id, req.user.dormId, res, next);
}

async function getAccountProfilePhoto(req, res, next) {
  return sendProfilePhoto(req.params.id, req.user.dormId, res, next);
}

async function sendProfilePhoto(userId, dormId, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT profile_photo_file, profile_photo_mime_type FROM users
       WHERE id = ? AND dorm_id = ? LIMIT 1`,
      [userId, dormId]
    );
    const photo = rows[0];
    if (!photo || !photo.profile_photo_file) {
      return next(new AppError(404, "NOT_FOUND", "Profile photo not found."));
    }
    return res.sendFile(photo.profile_photo_file, {
      root: profilePhotoDir,
      dotfiles: "deny",
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": photo.profile_photo_mime_type,
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function removeProfileFile(fileName) {
  if (!fileName) {
    return;
  }
  try {
    await fs.unlink(path.join(profilePhotoDir, fileName));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Could not remove an old profile photo:", error.message);
    }
  }
}

async function updateProfilePhoto(req, res, next) {
  const fileName = `${crypto.randomUUID()}.${req.validatedProfilePhoto.detectedExtension}`;
  const filePath = path.join(profilePhotoDir, fileName);
  let previousFileName;

  try {
    await fs.mkdir(profilePhotoDir, { recursive: true });
    await fs.writeFile(filePath, req.validatedProfilePhoto.buffer, { flag: "wx", mode: 0o600 });
    const [rows] = await db.execute(
      "SELECT profile_photo_file FROM users WHERE id = ? AND dorm_id = ? LIMIT 1",
      [req.user.id, req.user.dormId]
    );
    if (!rows[0]) {
      throw new AppError(401, "UNAUTHORIZED", "Your account is no longer available.");
    }
    previousFileName = rows[0].profile_photo_file;
    await db.execute(
      `UPDATE users
       SET profile_photo_file = ?, profile_photo_mime_type = ?
       WHERE id = ? AND dorm_id = ?`,
      [fileName, req.validatedProfilePhoto.detectedMimeType, req.user.id, req.user.dormId]
    );
    await removeProfileFile(previousFileName);
    return res.json({ profilePhotoUrl: "/api/users/me/photo" });
  } catch (error) {
    await removeProfileFile(fileName);
    return next(error);
  }
}

async function deleteProfilePhoto(req, res, next) {
  try {
    const [rows] = await db.execute(
      "SELECT profile_photo_file FROM users WHERE id = ? AND dorm_id = ? LIMIT 1",
      [req.user.id, req.user.dormId]
    );
    if (!rows[0]) {
      return next(new AppError(401, "UNAUTHORIZED", "Your account is no longer available."));
    }
    await db.execute(
      `UPDATE users
       SET profile_photo_file = NULL, profile_photo_mime_type = NULL
       WHERE id = ? AND dorm_id = ?`,
      [req.user.id, req.user.dormId]
    );
    await removeProfileFile(rows[0].profile_photo_file);
    return res.json({ profilePhotoUrl: null });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createUser,
  deleteProfilePhoto,
  getAccountProfilePhoto,
  getProfilePhoto,
  getMyProfileChange,
  listProfileChangeRequests,
  listUsers,
  resetTemporaryPassword,
  reviewProfileChange,
  submitMyProfileChange,
  setUserStatus,
  updateProfilePhoto,
  updateUser
};
