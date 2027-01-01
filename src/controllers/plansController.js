const db = require("../config/db");
const config = require("../config/env");
const khqrService = require("../services/khqr");
const AppError = require("../utils/AppError");

const validPeriods = new Set([1, 12, 24]);

async function listPlans(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT plans.id, plans.code, plans.name, plans.max_students,
              plans.max_technicians, plans.trial_days,
              plans.can_use_branding, plans.can_custom_primary_color,
              plans.can_use_cost_reports, plans.can_export_csv,
              plans.can_hide_powered_by, plan_prices.months,
              plan_prices.price_usd
       FROM plans
       LEFT JOIN plan_prices
         ON plan_prices.plan_id = plans.id AND plan_prices.active = 1
       WHERE plans.active = 1
       ORDER BY FIELD(plans.code, 'free_trial', 'starter', 'pro', 'business'),
                plan_prices.months`
    );
    const plans = new Map();
    for (const row of rows) {
      if (!plans.has(row.id)) {
        plans.set(row.id, {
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
          prices: []
        });
      }
      if (row.months !== null) {
        plans.get(row.id).prices.push({
          months: row.months,
          priceUsd: Number(row.price_usd)
        });
      }
    }
    return res.json({
      data: [...plans.values()],
      contactEmail: config.publicContactEmail || null,
      paymentUrl: config.khqrPaymentUrl || null,
      khqr: khqrService.getKhqrSummary()
    });
  } catch (error) {
    return next(error);
  }
}

async function getPlanKhqr(req, res, next) {
  try {
    const months = req.query.months ? Number(req.query.months) : 12;
    if (!validPeriods.has(months)) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a billing period of 1, 12, or 24 months.");
    }
    const [rows] = await db.execute(
      `SELECT plans.code, plans.name, plans.trial_days, plan_prices.price_usd
       FROM plans
       JOIN plan_prices
         ON plan_prices.plan_id = plans.id
        AND plan_prices.months = ?
        AND plan_prices.active = 1
       WHERE plans.code = ? AND plans.active = 1
       LIMIT 1`,
      [months, req.params.code]
    );
    const plan = rows[0];
    if (!plan || Number(plan.trial_days) > 0) {
      throw new AppError(404, "PLAN_UNAVAILABLE", "This paid plan or billing period is not available.");
    }

    const billNumber = `DF-${plan.code.slice(0, 6).toUpperCase()}-${months}M`;
    const image = await khqrService.generatePaymentKhqr({
      paymentId: `${plan.code}-${months}m`,
      amountUsd: plan.price_usd,
      billNumber,
      storeLabel: "DormFix",
      terminalLabel: `${plan.name} ${months}m`
    });

    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-KHQR-Mode": "dynamic",
      "X-KHQR-Expires-At": String(image.expiresAt),
      "X-KHQR-Amount": image.amountUsd,
      "X-KHQR-Currency": image.currency,
      "X-KHQR-Merchant": image.merchantName,
      "X-KHQR-Bill-Number": image.billNumber,
      "X-KHQR-Plan": `${plan.name} (${months}m)`
    });
    return res.type("image/png").send(image.buffer);
  } catch (error) {
    return next(error);
  }
}

module.exports = { getPlanKhqr, listPlans };
