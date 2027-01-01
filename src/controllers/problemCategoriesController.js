const crypto = require("node:crypto");
const db = require("../config/db");
const AppError = require("../utils/AppError");
const { getProblemCategories } = require("../services/systemSettings");

async function listCategories(req, res, next) {
  try {
    return res.json({ data: await getProblemCategories(req.user.dormId) });
  } catch (error) {
    return next(error);
  }
}

async function createCategory(req, res, next) {
  try {
    const categoryKey = `custom-${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
    const [orderRows] = await db.execute(
      `SELECT COALESCE(MAX(sort_order), 0) + 1 AS sort_order
       FROM problem_categories WHERE dorm_id = ?`,
      [req.user.dormId]
    );
    await db.execute(
      `INSERT INTO problem_categories
         (dorm_id, category_key, label_en, label_km, is_active, is_builtin, sort_order)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [
        req.user.dormId,
        categoryKey,
        req.body.labelEn,
        req.body.labelKm,
        req.body.active ? 1 : 0,
        orderRows[0].sort_order
      ]
    );
    const categories = await getProblemCategories(req.user.dormId);
    const category = categories.find((entry) => entry.key === categoryKey);
    return res.status(201).json({ data: category });
  } catch (error) {
    return next(error);
  }
}

async function updateCategory(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT category_key, is_active FROM problem_categories
       WHERE dorm_id = ? AND category_key = ? FOR UPDATE`,
      [req.user.dormId, req.params.key]
    );
    if (!rows[0]) {
      throw new AppError(404, "NOT_FOUND", "Problem category not found.");
    }
    if (rows[0].is_active && !req.body.active) {
      const [activeRows] = await connection.execute(
        `SELECT COUNT(*) AS total FROM problem_categories
         WHERE dorm_id = ? AND is_active = 1`,
        [req.user.dormId]
      );
      if (Number(activeRows[0].total) <= 1) {
        throw new AppError(
          409,
          "LAST_ACTIVE_CATEGORY",
          "At least one request category must remain active."
        );
      }
    }

    await connection.execute(
      `UPDATE problem_categories
       SET label_en = ?, label_km = ?, is_active = ?
       WHERE dorm_id = ? AND category_key = ?`,
      [
        req.body.labelEn,
        req.body.labelKm,
        req.body.active ? 1 : 0,
        req.user.dormId,
        req.params.key
      ]
    );
    await connection.commit();
    transactionStarted = false;
    const categories = await getProblemCategories(req.user.dormId);
    return res.json({
      data: categories.find((entry) => entry.key === req.params.key)
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back problem category update:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

module.exports = { createCategory, listCategories, updateCategory };
