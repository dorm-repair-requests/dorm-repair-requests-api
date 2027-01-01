const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");

const requestStatuses = ["Submitted", "Assigned", "In progress", "Done"];

function shapeSettings(row) {
  return {
    dormName: row.dorm_name,
    contactEmail: row.contact_email,
    contactPhone: row.contact_phone,
    defaultLanguage: row.default_language,
    studentEditUntil: row.student_edit_until,
    studentDeleteUntil: row.student_delete_until,
    notificationsEnabled: Boolean(row.notifications_enabled),
    photoMaxCount: row.photo_max_count,
    photoMaxSizeMb: Math.min(row.photo_max_size_mb, config.maxUploadMb, 5),
    maximumPhotoSizeMb: Math.min(config.maxUploadMb, 5)
  };
}

function requireDormId(dormId) {
  const id = Number(dormId);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new AppError(500, "TENANT_CONTEXT_MISSING", "The dorm context is unavailable.");
  }
  return id;
}

async function getSystemSettings(dormId, connection = db) {
  const tenantId = requireDormId(dormId);
  const [rows] = await connection.execute(
    `SELECT dorm_name, contact_email, contact_phone, default_language,
            student_edit_until, student_delete_until, notifications_enabled,
            photo_max_count, photo_max_size_mb
     FROM system_settings
     WHERE dorm_id = ?
     LIMIT 1`,
    [tenantId]
  );
  if (!rows[0]) {
    throw new AppError(
      500,
      "SYSTEM_SETTINGS_MISSING",
      "System settings are not initialized. Run the database migration."
    );
  }
  return shapeSettings(rows[0]);
}

async function getProblemCategories(dormId, connection = db, includeInactive = true) {
  const tenantId = requireDormId(dormId);
  const [rows] = await connection.execute(
    `SELECT category_key, label_en, label_km, is_active, is_builtin, sort_order
     FROM problem_categories
     WHERE dorm_id = ? ${includeInactive ? "" : "AND is_active = 1"}
     ORDER BY sort_order ASC, label_en ASC`,
    [tenantId]
  );
  return rows.map((row) => ({
    key: row.category_key,
    labelEn: row.label_en,
    labelKm: row.label_km,
    active: Boolean(row.is_active),
    builtIn: Boolean(row.is_builtin),
    sortOrder: row.sort_order
  }));
}

async function insertNotification(connection, dormId, userId, requestId, type, text) {
  const tenantId = requireDormId(dormId);
  const settings = await getSystemSettings(tenantId, connection);
  if (!settings.notificationsEnabled) {
    return;
  }
  await connection.execute(
    `INSERT INTO notifications (dorm_id, user_id, request_id, type, text)
     VALUES (?, ?, ?, ?, ?)`,
    [tenantId, userId, requestId, type, text]
  );
}

function statusIsWithinLimit(status, limit) {
  if (limit === "Never") {
    return false;
  }
  const statusIndex = requestStatuses.indexOf(status);
  const limitIndex = requestStatuses.indexOf(limit);
  return statusIndex >= 0 && limitIndex >= 0 && statusIndex <= limitIndex;
}

module.exports = {
  getProblemCategories,
  getSystemSettings,
  insertNotification,
  requireDormId,
  requestStatuses,
  shapeSettings,
  statusIsWithinLimit
};
