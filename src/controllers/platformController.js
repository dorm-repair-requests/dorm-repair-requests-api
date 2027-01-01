const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");
const { toIsoDate } = require("../utils/dates");
const { addUtcMonths } = require("../services/paymentDates");

function createDormSlug(name) {
  const base = name.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70) || "dorm";
  return `${base}-${randomBytes(6).toString("hex")}`;
}

function formatSqlDate(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}


let archiveColumnEnsured = false;

function isMissingColumnError(error) {
  return Boolean(
    error && (
      error.code === "ER_BAD_FIELD_ERROR"
      || error.errno === 1054
      || /Unknown column/i.test(String(error.message || ""))
    )
  );
}

async function tryAddArchivedAtColumn() {
  if (archiveColumnEnsured) return false;
  archiveColumnEnsured = true;
  try {
    await db.execute("ALTER TABLE dorms ADD COLUMN archived_at DATETIME NULL");
    return true;
  } catch (alterError) {
    if (alterError && (alterError.code === "ER_DUP_FIELDNAME" || alterError.errno === 1060)) {
      return true;
    }
    console.warn("Could not auto-add dorms.archived_at column:", alterError.message);
    return false;
  }
}

async function queryDashboardData(includeArchived = true) {
  const dormSql = includeArchived
    ? `SELECT status, COUNT(*) AS count FROM dorms
       WHERE archived_at IS NULL
       GROUP BY status`
    : "SELECT status, COUNT(*) AS count FROM dorms GROUP BY status";
  const archivedPromise = includeArchived
    ? db.execute("SELECT COUNT(*) AS count FROM dorms WHERE archived_at IS NOT NULL")
    : Promise.resolve([[{ count: 0 }]]);

  const [[dormRows], [archivedRows], [paymentRows], [subscriptionRows], [incomeRows]] = await Promise.all([
    db.execute(dormSql),
    archivedPromise,
    db.execute(
      `SELECT COUNT(*) AS count FROM payments WHERE status = 'pending_review'`
    ),
    db.execute(
      `SELECT state, COUNT(*) AS count
       FROM subscriptions
       WHERE state IN ('trial', 'active', 'past_due', 'expired', 'cancelled')
       GROUP BY state`
    ),
    db.execute(
      `SELECT COALESCE(SUM(amount), 0) AS monthly_income
       FROM payments
       WHERE status = 'approved'
         AND reviewed_at >= DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01 00:00:00')
         AND reviewed_at < DATE_ADD(DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-01 00:00:00'), INTERVAL 1 MONTH)`
    )
  ]);

  const dormStatus = Object.fromEntries(dormRows.map((row) => [row.status, Number(row.count)]));
  const subscriptionStatus = Object.fromEntries(subscriptionRows.map((row) => [row.state, Number(row.count)]));
  return {
    dorms: {
      active: dormStatus.active || 0,
      suspended: dormStatus.suspended || 0,
      total: (dormStatus.active || 0) + (dormStatus.suspended || 0),
      archived: Number(archivedRows[0]?.count || 0)
    },
    subscriptions: subscriptionStatus,
    paymentsPendingReview: Number(paymentRows[0]?.count || 0),
    monthlyApprovedIncomeUsd: Number(incomeRows[0]?.monthly_income || 0)
  };
}

async function getDashboard(req, res, next) {
  try {
    try {
      return res.json({ data: await queryDashboardData(true) });
    } catch (error) {
      if (!isMissingColumnError(error)) throw error;
      const added = await tryAddArchivedAtColumn();
      return res.json({ data: await queryDashboardData(added) });
    }
  } catch (error) {
    return next(error);
  }
}

async function queryDormRows(status, includeArchived = true) {
  const parameters = [];
  if (!includeArchived && status === "archived") {
    return [];
  }
  let whereClause = "1 = 1";
  if (includeArchived) {
    whereClause = status === "archived" ? "dorms.archived_at IS NOT NULL" : "dorms.archived_at IS NULL";
  }
  if (status && status !== "archived") {
    whereClause += " AND dorms.status = ?";
    parameters.push(status);
  }
  const archivedSelect = includeArchived ? "dorms.archived_at" : "NULL AS archived_at";
  const [rows] = await db.execute(
    `SELECT dorms.id, dorms.name, dorms.slug, dorms.status, dorms.created_at,
            ${archivedSelect},
            users.name AS manager_name, users.email AS manager_email,
            plans.code AS plan_code, plans.name AS plan_name,
            subscriptions.state AS subscription_state,
            subscriptions.ends_at AS subscription_ends_at,
            (SELECT COUNT(*) FROM users
             WHERE users.dorm_id = dorms.id AND users.role = 'student'
               AND users.is_active = 1) AS active_students,
            (SELECT COUNT(*) FROM users
             WHERE users.dorm_id = dorms.id AND users.role = 'technician'
               AND users.is_active = 1) AS active_technicians
     FROM dorms
     LEFT JOIN users ON users.id = (
       SELECT manager.id
       FROM users manager
       WHERE manager.dorm_id = dorms.id AND manager.role = 'manager'
       ORDER BY manager.id ASC
       LIMIT 1
     )
     LEFT JOIN subscriptions ON subscriptions.id = (
       SELECT latest.id
       FROM subscriptions latest
       WHERE latest.dorm_id = dorms.id
       ORDER BY latest.id DESC
       LIMIT 1
     )
     LEFT JOIN plans ON plans.id = subscriptions.plan_id
     WHERE ${whereClause}
     ORDER BY dorms.created_at DESC, dorms.id DESC
     LIMIT 100`,
    parameters
  );
  return rows;
}

async function listDorms(req, res, next) {
  try {
    const status = req.query.status;
    let rows;
    try {
      rows = await queryDormRows(status, true);
    } catch (error) {
      if (!isMissingColumnError(error)) throw error;
      const added = await tryAddArchivedAtColumn();
      rows = await queryDormRows(status, added);
    }
    return res.json({
      data: rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        createdAt: toIsoDate(row.created_at),
        archivedAt: toIsoDate(row.archived_at),
        managerName: row.manager_name || null,
        managerEmail: row.manager_email || null,
        planCode: row.plan_code || null,
        planName: row.plan_name || null,
        subscriptionState: row.subscription_state || null,
        subscriptionEndsAt: toIsoDate(row.subscription_ends_at),
        activeStudents: Number(row.active_students || 0),
        activeTechnicians: Number(row.active_technicians || 0)
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function createDorm(req, res, next) {
  let connection;
  try {
    const dormName = req.body.dormName.trim();
    const managerName = req.body.managerName.trim();
    const managerLogin = req.body.managerLogin.trim();
    const managerEmail = req.body.managerEmail.trim().toLowerCase();
    const managerPassword = req.body.managerPassword;
    const planCode = req.body.planCode.trim();
    const months = Number(req.body.months);
    const passwordHash = await bcrypt.hash(managerPassword, 12);
    const slug = createDormSlug(dormName);

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [emailRows] = await connection.execute(
      "SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE",
      [managerEmail]
    );
    if (emailRows[0]) {
      throw new AppError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "An account already uses this email address."
      );
    }

    const [planRows] = await connection.execute(
      `SELECT id, code, name
       FROM plans
       WHERE code = ? AND active = 1 AND trial_days = 0
       LIMIT 1 FOR UPDATE`,
      [planCode]
    );
    const plan = planRows[0];
    if (!plan) {
      throw new AppError(400, "PLAN_UNAVAILABLE", "Choose an active paid plan.");
    }

    const [dormResult] = await connection.execute(
      "INSERT INTO dorms (name, slug, status) VALUES (?, ?, 'active')",
      [dormName, slug]
    );
    const dormId = dormResult.insertId;
    await connection.execute(
      `INSERT INTO users (
         dorm_id, name, login, email, email_verified_at, password_hash,
         role, is_active, must_change_password
       ) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), ?, 'manager', 1, 1)`,
      [dormId, managerName, managerLogin, managerEmail, passwordHash]
    );
    await connection.execute(
      "INSERT INTO system_settings (dorm_id, dorm_name) VALUES (?, ?)",
      [dormId, dormName]
    );
    await connection.execute(
      `INSERT INTO problem_categories (
         dorm_id, category_key, label_en, label_km, is_active, is_builtin, sort_order
       )
       SELECT ?, category_key, label_en, label_km, is_active, is_builtin, sort_order
       FROM problem_categories
       WHERE dorm_id = (SELECT id FROM dorms WHERE slug = 'demo-dorm' LIMIT 1)`,
      [dormId]
    );

    const [nowRows] = await connection.execute("SELECT UTC_TIMESTAMP() AS starts_at");
    const startsAt = new Date(nowRows[0].starts_at);
    const endsAt = addUtcMonths(startsAt, months);
    const [subscriptionResult] = await connection.execute(
      `INSERT INTO subscriptions (
         dorm_id, plan_id, months, price_paid, state, starts_at, ends_at
       ) VALUES (?, ?, ?, 0, 'active', ?, ?)`,
      [dormId, plan.id, months, formatSqlDate(startsAt), formatSqlDate(endsAt)]
    );

    await connection.commit();
    return res.status(201).json({
      message: `${dormName} was created and its ${plan.name} plan was activated.`,
      data: {
        dormId,
        dormName,
        dormSlug: slug,
        managerName,
        managerLogin,
        managerEmail,
        planCode: plan.code,
        planName: plan.name,
        months,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        subscriptionId: subscriptionResult.insertId
      }
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back dorm creation:", rollbackError);
      }
    }
    if (error.code === "ER_DUP_ENTRY") {
      return next(new AppError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "An account already uses this email address."
      ));
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function setDormStatus(req, res, next) {
  try {
    const [result] = await db.execute(
      "UPDATE dorms SET status = ? WHERE id = ? AND archived_at IS NULL",
      [req.body.status, req.params.id]
    );
    if (!result.affectedRows) {
      const [rows] = await db.execute(
        "SELECT id, archived_at FROM dorms WHERE id = ? LIMIT 1",
        [req.params.id]
      );
      if (rows[0]?.archived_at) {
        throw new AppError(409, "DORM_ARCHIVED", "Restore this dorm before changing its access status.");
      }
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }
    return res.json({
      id: Number(req.params.id),
      status: req.body.status,
      message: req.body.status === "suspended"
        ? "Dorm suspended. Existing data is retained and tenant writes are blocked."
        : "Dorm reactivated."
    });
  } catch (error) {
    return next(error);
  }
}

async function setDormArchived(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [dormRows] = await connection.execute(
      "SELECT id, slug, status, archived_at FROM dorms WHERE id = ? LIMIT 1 FOR UPDATE",
      [req.params.id]
    );
    const dorm = dormRows[0];
    if (!dorm) {
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }
    if (dorm.slug === "demo-dorm") {
      throw new AppError(409, "DEMO_DORM_PROTECTED", "The demo dorm cannot be archived.");
    }
    if (Boolean(dorm.archived_at) === req.body.archived) {
      throw new AppError(
        409,
        req.body.archived ? "DORM_ALREADY_ARCHIVED" : "DORM_NOT_ARCHIVED",
        req.body.archived ? "This dorm is already archived." : "This dorm is not archived."
      );
    }

    if (req.body.archived) {
      await connection.execute(
        "UPDATE dorms SET status = 'suspended', archived_at = UTC_TIMESTAMP() WHERE id = ?",
        [req.params.id]
      );
    } else {
      await connection.execute(
        "UPDATE dorms SET archived_at = NULL WHERE id = ?",
        [req.params.id]
      );
    }

    await connection.commit();
    return res.json({
      id: Number(req.params.id),
      archived: req.body.archived,
      status: req.body.archived ? "suspended" : dorm.status,
      message: req.body.archived
        ? "Dorm archived and sign-in suspended. Tenant data and billing records are retained; subscription dates are unchanged."
        : "Dorm restored as suspended. Reactivate access separately when ready."
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back dorm archive change:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}


async function setSubscriptionStatus(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [dormRows] = await connection.execute(
      "SELECT id, name, archived_at FROM dorms WHERE id = ? LIMIT 1 FOR UPDATE",
      [req.params.id]
    );
    if (!dormRows[0]) {
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }
    if (dormRows[0].archived_at) {
      throw new AppError(409, "DORM_ARCHIVED", "Restore this dorm before changing its subscription.");
    }

    const [subscriptionRows] = await connection.execute(
      `SELECT id, months, state
       FROM subscriptions
       WHERE dorm_id = ?
       ORDER BY id DESC
       LIMIT 1 FOR UPDATE`,
      [req.params.id]
    );
    if (!subscriptionRows[0]) {
      throw new AppError(409, "SUBSCRIPTION_NOT_FOUND", "This dorm does not have a subscription.");
    }

    if (req.body.status === "active") {
      const startsAt = new Date();
      const months = Number(subscriptionRows[0].months) || 1;
      const endsAt = addUtcMonths(startsAt, months);
      await connection.execute(
        `UPDATE subscriptions
         SET state = 'active', starts_at = ?, ends_at = ?, cancel_at_period_end = 0
         WHERE id = ? AND dorm_id = ?`,
        [
          startsAt.toISOString().slice(0, 19).replace("T", " "),
          endsAt.toISOString().slice(0, 19).replace("T", " "),
          subscriptionRows[0].id,
          req.params.id
        ]
      );
      await connection.execute(
        "UPDATE dorms SET status = 'active' WHERE id = ?",
        [req.params.id]
      );
    } else {
      const now = new Date();
      const sqlNow = now.toISOString().slice(0, 19).replace("T", " ");
      await connection.execute(
        `UPDATE subscriptions
         SET state = 'cancelled', starts_at = COALESCE(starts_at, ?),
             ends_at = ?, cancel_at_period_end = 0
         WHERE id = ? AND dorm_id = ?`,
        [sqlNow, sqlNow, subscriptionRows[0].id, req.params.id]
      );
      await connection.execute(
        "UPDATE dorms SET status = 'suspended' WHERE id = ?",
        [req.params.id]
      );
    }
    await connection.commit();
    return res.json({
      id: Number(req.params.id),
      subscriptionId: subscriptionRows[0].id,
      status: req.body.status,
      message: req.body.status === "active"
        ? "Subscription activated and dorm access restored."
        : "Subscription suspended and dorm access blocked."
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back subscription status change:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function removeUploadedFiles(filePaths) {
  for (const filePath of filePaths) {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if (error.code !== "ENOENT") {
        console.error("Could not remove dorm upload file:", error.message);
      }
    }
  }
}

async function deleteDorm(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [dormRows] = await connection.execute(
      "SELECT id, name, slug FROM dorms WHERE id = ? LIMIT 1 FOR UPDATE",
      [req.params.id]
    );
    const dorm = dormRows[0];
    if (!dorm) {
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }
    if (dorm.slug === "demo-dorm") {
      throw new AppError(409, "DEMO_DORM_PROTECTED", "The demo dorm cannot be deleted.");
    }

    const dormId = dorm.id;
    const [brandingRows] = await connection.execute(
      "SELECT logo_file, background_file FROM dorm_branding WHERE dorm_id = ?",
      [dormId]
    );
    const [receiptRows] = await connection.execute(
      "SELECT receipt_file FROM payments WHERE dorm_id = ? AND receipt_file IS NOT NULL",
      [dormId]
    );
    const [profilePhotoRows] = await connection.execute(
      "SELECT profile_photo_file FROM users WHERE dorm_id = ? AND profile_photo_file IS NOT NULL",
      [dormId]
    );
    const [requestPhotoRows] = await connection.execute(
      `SELECT rp.file_name
       FROM request_photos rp
       JOIN requests r ON r.id = rp.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );

    const filesToDelete = [];
    for (const row of brandingRows) {
      if (row.logo_file) {
        filesToDelete.push(path.join(config.uploadDir, "dorm-branding", path.basename(row.logo_file)));
      }
      if (row.background_file) {
        filesToDelete.push(path.join(config.uploadDir, "dorm-branding", path.basename(row.background_file)));
      }
    }
    for (const row of receiptRows) {
      if (row.receipt_file) {
        filesToDelete.push(path.join(config.uploadDir, "payment-receipts", path.basename(row.receipt_file)));
      }
    }
    for (const row of profilePhotoRows) {
      if (row.profile_photo_file) {
        filesToDelete.push(path.join(config.uploadDir, "profile-photos", path.basename(row.profile_photo_file)));
      }
    }
    for (const row of requestPhotoRows) {
      if (row.file_name) {
        filesToDelete.push(path.join(config.uploadDir, path.basename(row.file_name)));
      }
    }

    await connection.execute("DELETE FROM notifications WHERE dorm_id = ?", [dormId]);
    await connection.execute(
      `DELETE m FROM messages m
       JOIN requests r ON r.id = m.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE rp FROM request_photos rp
       JOIN requests r ON r.id = rp.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE sh FROM status_history sh
       JOIN requests r ON r.id = sh.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE reh FROM request_edit_history reh
       JOIN requests r ON r.id = reh.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE rah FROM request_assignment_history rah
       JOIN requests r ON r.id = rah.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE rev FROM request_cost_reviews rev
       JOIN request_cost_reports rep ON rep.id = rev.cost_report_id
       JOIN requests r ON r.id = rep.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE item FROM request_cost_report_items item
       JOIN request_cost_reports rep ON rep.id = item.cost_report_id
       JOIN requests r ON r.id = rep.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `UPDATE request_cost_reports rep
       JOIN requests r ON r.id = rep.request_id
       SET rep.supersedes_id = NULL
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE rep FROM request_cost_reports rep
       JOIN requests r ON r.id = rep.request_id
       WHERE r.dorm_id = ?`,
      [dormId]
    );
    await connection.execute("DELETE FROM requests WHERE dorm_id = ?", [dormId]);
    await connection.execute(
      `DELETE pcr FROM profile_change_requests pcr
       JOIN users u ON u.id = pcr.user_id
       WHERE u.dorm_id = ?`,
      [dormId]
    );
    await connection.execute(
      `DELETE et FROM email_tokens et
       JOIN users u ON u.id = et.user_id
       WHERE u.dorm_id = ?`,
      [dormId]
    );
    await connection.execute("DELETE FROM payments WHERE dorm_id = ?", [dormId]);
    await connection.execute(
      `DELETE see FROM subscription_email_events see
       JOIN subscriptions s ON s.id = see.subscription_id
       WHERE s.dorm_id = ?`,
      [dormId]
    );
    await connection.execute("DELETE FROM subscriptions WHERE dorm_id = ?", [dormId]);
    await connection.execute("DELETE FROM dorm_branding WHERE dorm_id = ?", [dormId]);
    await connection.execute("DELETE FROM system_settings WHERE dorm_id = ?", [dormId]);
    await connection.execute("DELETE FROM problem_categories WHERE dorm_id = ?", [dormId]);
    await connection.execute("DELETE FROM users WHERE dorm_id = ?", [dormId]);
    await connection.execute("DELETE FROM dorms WHERE id = ?", [dormId]);

    await connection.commit();
    await removeUploadedFiles(filesToDelete);

    return res.json({
      id: Number(dormId),
      slug: dorm.slug,
      message: `${dorm.name} was permanently deleted.`
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back dorm deletion:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = {
  createDorm,
  deleteDorm,
  getDashboard,
  listDorms,
  setDormArchived,
  setDormStatus,
  setSubscriptionStatus
};
