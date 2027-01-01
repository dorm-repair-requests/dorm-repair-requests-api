const db = require("../config/db");
const AppError = require("../utils/AppError");

async function listManagedPlans(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT plans.id, plans.code, plans.name, plans.max_students,
              plans.max_technicians, plans.trial_days,
              plans.can_use_branding, plans.can_custom_primary_color,
              plans.can_use_cost_reports, plans.can_export_csv,
              plans.can_hide_powered_by, plans.active,
              plan_prices.id AS price_id, plan_prices.months,
              plan_prices.price_usd, plan_prices.active AS price_active
       FROM plans
       LEFT JOIN plan_prices
         ON plan_prices.plan_id = plans.id
       ORDER BY FIELD(plans.code, 'free_trial', 'starter', 'pro', 'business'),
                plan_prices.months`
    );
    const plans = new Map();
    for (const row of rows) {
      if (!plans.has(row.id)) {
        plans.set(row.id, {
          id: row.id,
          code: row.code,
          name: row.name,
          maxStudents: row.max_students,
          maxTechnicians: row.max_technicians,
          trialDays: row.trial_days,
          features: {
            branding: Boolean(row.can_use_branding),
            customPrimaryColor: Boolean(row.can_custom_primary_color),
            costReports: Boolean(row.can_use_cost_reports),
            exportCsv: Boolean(row.can_export_csv),
            hidePoweredBy: Boolean(row.can_hide_powered_by)
          },
          active: Boolean(row.active),
          prices: []
        });
      }
      if (row.price_id) {
        plans.get(row.id).prices.push({
          months: row.months,
          priceUsd: Number(row.price_usd),
          active: Boolean(row.price_active)
        });
      }
    }
    return res.json({ data: [...plans.values()] });
  } catch (error) {
    return next(error);
  }
}

async function updateManagedPlan(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [planRows] = await connection.execute(
      `SELECT id, code, trial_days FROM plans WHERE id = ? LIMIT 1 FOR UPDATE`,
      [req.params.id]
    );
    const existing = planRows[0];
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Plan not found.");
    }

    const name = String(req.body.name).trim();
    const maxStudents = req.body.maxStudents;
    const maxTechnicians = req.body.maxTechnicians;
    const trialDays = req.body.trialDays;
    const features = req.body.features;
    const active = req.body.active ? 1 : 0;

    if (existing.trial_days > 0 && trialDays !== existing.trial_days) {
      throw new AppError(400, "TRIAL_DAYS_IMMUTABLE", "The free-trial duration is fixed at 14 days.");
    }

    await connection.execute(
      `UPDATE plans
       SET name = ?, max_students = ?, max_technicians = ?, trial_days = ?,
           can_use_branding = ?, can_custom_primary_color = ?,
           can_use_cost_reports = ?, can_export_csv = ?, can_hide_powered_by = ?,
           active = ?
       WHERE id = ?`,
      [
        name,
        maxStudents,
        maxTechnicians,
        trialDays,
        features.branding ? 1 : 0,
        features.customPrimaryColor ? 1 : 0,
        features.costReports ? 1 : 0,
        features.exportCsv ? 1 : 0,
        features.hidePoweredBy ? 1 : 0,
        active,
        existing.id
      ]
    );

    for (const price of req.body.prices || []) {
      if (![1, 12, 24].includes(price.months)) {
        throw new AppError(400, "VALIDATION_ERROR", "Choose 1, 12, or 24 months.");
      }
      await connection.execute(
        `INSERT INTO plan_prices (plan_id, months, price_usd, active)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE price_usd = VALUES(price_usd), active = VALUES(active)`,
        [existing.id, price.months, price.priceUsd, price.active ? 1 : 0]
      );
    }

    await connection.commit();
    return res.json({
      message: `${name} was updated.`,
      data: {
        id: existing.id,
        code: existing.code,
        name,
        maxStudents,
        maxTechnicians,
        trialDays,
        features,
        active: Boolean(active),
        prices: req.body.prices || []
      }
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back plan update:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = { listManagedPlans, updateManagedPlan };
