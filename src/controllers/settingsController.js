const db = require("../config/db");
const AppError = require("../utils/AppError");
const { getProblemCategories, getSystemSettings } = require("../services/systemSettings");

async function getSettings(req, res, next) {
  try {
    const [settings, categories] = await Promise.all([
      getSystemSettings(req.user.dormId),
      getProblemCategories(req.user.dormId)
    ]);
    return res.json({ data: settings, categories });
  } catch (error) {
    return next(error);
  }
}

async function updateSettings(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    await connection.execute(
      `UPDATE system_settings
       SET dorm_name = ?, contact_email = ?, contact_phone = ?,
           default_language = ?, student_edit_until = ?, student_delete_until = ?,
           notifications_enabled = ?, photo_max_count = ?, photo_max_size_mb = ?
       WHERE dorm_id = ?`,
      [
        req.body.dormName,
        req.body.contactEmail || null,
        req.body.contactPhone || null,
        req.body.defaultLanguage,
        req.body.studentEditUntil,
        req.body.studentDeleteUntil,
        req.body.notificationsEnabled ? 1 : 0,
        req.body.photoMaxCount,
        req.body.photoMaxSizeMb,
        req.user.dormId
      ]
    );
    const [settings, categories] = await Promise.all([
      getSystemSettings(req.user.dormId, connection),
      getProblemCategories(req.user.dormId, connection)
    ]);
    await connection.commit();
    transactionStarted = false;
    return res.json({ data: settings, categories });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back system settings update:", rollbackError);
      }
    }
    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      return next(new AppError(404, "SYSTEM_SETTINGS_MISSING", "System settings are not initialized."));
    }
    return next(error);
  } finally {
    connection.release();
  }
}

module.exports = { getSettings, updateSettings };
