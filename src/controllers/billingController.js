const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const db = require("../config/db");
const config = require("../config/env");
const emailService = require("../services/email");
const { addUtcMonths, centsToUsd, priceToCents, unusedCreditCents } = require("../services/paymentDates");
const AppError = require("../utils/AppError");
const { toIsoDate } = require("../utils/dates");
const khqrService = require("../services/khqr");

const validPeriods = new Set([1, 12, 24]);
const imageExtensions = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"]
]);

function paymentReceiptDirectory() {
  return path.join(config.uploadDir, "payment-receipts");
}

function formatSqlDate(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function publicSubscription(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    planCode: row.plan_code,
    planName: row.plan_name,
    state: row.state,
    months: row.months,
    pricePaidUsd: Number(row.price_paid),
    startsAt: toIsoDate(row.starts_at),
    endsAt: toIsoDate(row.ends_at),
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    maxStudents: row.max_students,
    maxTechnicians: row.max_technicians,
    features: {
      branding: Boolean(row.can_use_branding),
      customPrimaryColor: Boolean(row.can_custom_primary_color),
      costReports: Boolean(row.can_use_cost_reports),
      exportCsv: Boolean(row.can_export_csv),
      hidePoweredBy: Boolean(row.can_hide_powered_by)
    },
    activeStudents: row.active_students,
    activeTechnicians: row.active_technicians,
    scheduledDowngrade: row.downgrade_plan_code
      ? {
          planCode: row.downgrade_plan_code,
          planName: row.downgrade_plan_name,
          months: row.downgrade_months,
          requestedAt: toIsoDate(row.downgrade_requested_at)
        }
      : null
  };
}

async function readKhqrImage() {
  if (!config.khqrImagePath) {
    throw new AppError(503, "PAYMENT_NOT_CONFIGURED", "The dorm payment QR code has not been configured.");
  }
  let buffer;
  try {
    buffer = await fs.readFile(config.khqrImagePath);
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new AppError(503, "PAYMENT_NOT_CONFIGURED", "The dorm payment QR code is not available.");
    }
    throw error;
  }
  const { fileTypeFromBuffer } = await import("file-type");
  const detectedType = await fileTypeFromBuffer(buffer);
  if (!detectedType || !imageExtensions.has(detectedType.mime)) {
    throw new AppError(503, "PAYMENT_NOT_CONFIGURED", "The configured payment QR must be a JPG or PNG image.");
  }
  return { buffer, mimeType: detectedType.mime };
}

async function ensurePaymentConfigured() {
  if (khqrService.hasDynamicKhqrSettings()) {
    if (!khqrService.isDynamicKhqrConfigured()) {
      throw new AppError(
        503,
        "KHQR_CONFIGURATION_INVALID",
        "Complete the dynamic KHQR account settings before accepting payments."
      );
    }
    return;
  }

  if (config.khqrImagePath) {
    try {
      await readKhqrImage();
      return;
    } catch (error) {
      if (!config.khqrPaymentUrl || error.code !== "PAYMENT_NOT_CONFIGURED") {
        throw error;
      }
    }
  }
  if (!config.khqrPaymentUrl) {
    await readKhqrImage();
  }
}

async function getBilling(req, res, next) {
  try {
    const [subscriptionRows] = await db.execute(
      `SELECT subscriptions.id, subscriptions.months, subscriptions.price_paid,
              subscriptions.state, subscriptions.starts_at, subscriptions.ends_at,
              subscriptions.cancel_at_period_end,
              subscriptions.downgrade_months, subscriptions.downgrade_requested_at,
              plans.code AS plan_code,
              plans.name AS plan_name, plans.max_students, plans.max_technicians,
              plans.can_use_branding, plans.can_custom_primary_color,
              plans.can_use_cost_reports, plans.can_export_csv,
              plans.can_hide_powered_by,
              downgrade_plan.code AS downgrade_plan_code,
              downgrade_plan.name AS downgrade_plan_name,
              (SELECT COUNT(*) FROM users
               WHERE users.dorm_id = subscriptions.dorm_id
                 AND users.role = 'student' AND users.is_active = 1) AS active_students,
              (SELECT COUNT(*) FROM users
               WHERE users.dorm_id = subscriptions.dorm_id
                 AND users.role = 'technician' AND users.is_active = 1) AS active_technicians
       FROM subscriptions
       JOIN plans ON plans.id = subscriptions.plan_id
       LEFT JOIN plans AS downgrade_plan
         ON downgrade_plan.id = subscriptions.downgrade_plan_id
       WHERE subscriptions.dorm_id = ?
       ORDER BY
         CASE
           WHEN subscriptions.state IN ('trial', 'active', 'past_due')
             AND subscriptions.starts_at <= UTC_TIMESTAMP()
             AND subscriptions.ends_at > UTC_TIMESTAMP() THEN 0
           WHEN subscriptions.state = 'pending_payment' THEN 1
           ELSE 2
         END,
         subscriptions.id DESC
       LIMIT 1`,
      [req.user.dormId]
    );
    const [paymentRows] = await db.execute(
      `SELECT payments.id, payments.amount, payments.credit_amount,
              payments.intent, payments.months, payments.status,
              payments.reject_reason, payments.receipt_file,
              payments.created_at, plans.name AS plan_name
       FROM payments
       JOIN plans ON plans.id = payments.plan_id
       WHERE payments.dorm_id = ?
       ORDER BY payments.created_at DESC, payments.id DESC
       LIMIT 50`,
      [req.user.dormId]
    );
    const [planRows] = await db.execute(
      `SELECT plans.code, plans.name, plans.max_students, plans.max_technicians,
              plans.can_use_branding, plans.can_custom_primary_color,
              plans.can_use_cost_reports, plans.can_export_csv,
              plans.can_hide_powered_by, plan_prices.months, plan_prices.price_usd
       FROM plans
       JOIN plan_prices ON plan_prices.plan_id = plans.id AND plan_prices.active = 1
       WHERE plans.active = 1 AND plans.trial_days = 0
       ORDER BY FIELD(plans.code, 'starter', 'pro', 'business'), plan_prices.months`
    );
    const planMap = new Map();
    for (const row of planRows) {
      if (!planMap.has(row.code)) {
        planMap.set(row.code, {
          code: row.code,
          name: row.name,
          maxStudents: row.max_students,
          maxTechnicians: row.max_technicians,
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
      planMap.get(row.code).prices.push({
        months: row.months,
        priceUsd: Number(row.price_usd)
      });
    }

    return res.json({
      paymentUrl: config.khqrPaymentUrl || null,
      khqr: khqrService.getKhqrSummary(),
      subscription: publicSubscription(subscriptionRows[0]),
      plans: [...planMap.values()],
      payments: paymentRows.map((payment) => ({
        id: payment.id,
        planName: payment.plan_name,
        intent: payment.intent,
        months: payment.months,
        amountUsd: Number(payment.amount),
        creditUsd: Number(payment.credit_amount),
        status: payment.status,
        rejectionReason: payment.reject_reason,
        receiptAvailable: Boolean(payment.receipt_file),
        createdAt: toIsoDate(payment.created_at)
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function getKhqr(req, res, next) {
  try {
    const planCode = typeof req.query.planCode === "string" ? req.query.planCode.trim() : "";
    if (!planCode) {
      const image = await readKhqrImage();
      res.set("Cache-Control", "private, no-store");
      return res.type(image.mimeType).send(image.buffer);
    }

    const months = Number.parseInt(String(req.query.months || "12"), 10);
    if (!validPeriods.has(months)) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a billing period of 1, 12, or 24 months.");
    }

    const [planRows] = await db.execute(
      `SELECT plans.id, plans.code, plans.name, plans.trial_days,
              plans.max_students, plans.max_technicians,
              plans.can_custom_primary_color, plans.can_use_cost_reports,
              plans.can_export_csv, plans.can_hide_powered_by,
              plan_prices.price_usd
       FROM plans
       JOIN plan_prices
         ON plan_prices.plan_id = plans.id
        AND plan_prices.months = ?
        AND plan_prices.active = 1
       WHERE plans.code = ? AND plans.active = 1
       LIMIT 1`,
      [months, planCode]
    );
    const plan = planRows[0];
    if (!plan || Number(plan.trial_days) > 0) {
      throw new AppError(404, "PLAN_UNAVAILABLE", "Choose an available paid plan and billing period.");
    }

    let amountCents = priceToCents(plan.price_usd);
    if (req.user && req.user.dormId) {
      const [currentRows] = await db.execute(
        `SELECT subscriptions.price_paid, subscriptions.starts_at,
                subscriptions.ends_at, subscriptions.state,
                plans.max_students, plans.max_technicians,
                plans.can_custom_primary_color, plans.can_use_cost_reports,
                plans.can_export_csv, plans.can_hide_powered_by
         FROM subscriptions
         JOIN plans ON plans.id = subscriptions.plan_id
         WHERE subscriptions.dorm_id = ?
           AND subscriptions.state IN ('active', 'past_due')
           AND subscriptions.starts_at <= UTC_TIMESTAMP()
           AND subscriptions.ends_at > UTC_TIMESTAMP()
         ORDER BY subscriptions.starts_at DESC, subscriptions.id DESC
         LIMIT 1`,
        [req.user.dormId]
      );
      const current = currentRows[0];
      if (current) {
        const isUpgrade = Number(plan.max_students) > Number(current.max_students)
          || Number(plan.max_technicians) > Number(current.max_technicians)
          || (Boolean(plan.can_custom_primary_color) && !Boolean(current.can_custom_primary_color))
          || (Boolean(plan.can_use_cost_reports) && !Boolean(current.can_use_cost_reports))
          || (Boolean(plan.can_export_csv) && !Boolean(current.can_export_csv))
          || (Boolean(plan.can_hide_powered_by) && !Boolean(current.can_hide_powered_by));
        if (isUpgrade) {
          const credit = unusedCreditCents(current.price_paid, current.starts_at, current.ends_at, new Date());
          amountCents = Math.max(0, amountCents - credit);
        }
      }
    }

    if (amountCents <= 0) {
      throw new AppError(400, "NO_PAYMENT_DUE", "No payment is due for this plan change.");
    }

    const amountUsd = centsToUsd(amountCents);
    const billNumber = `DF-${plan.code.slice(0, 6).toUpperCase()}-${months}M`;
    const image = await khqrService.generatePaymentKhqr({
      paymentId: `${plan.code}-${months}m`,
      amountUsd,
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

async function getPaymentKhqr(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT amount, status
       FROM payments
       WHERE id = ? AND dorm_id = ?
       LIMIT 1`,
      [req.params.id, req.user.dormId]
    );
    const payment = rows[0];
    if (!payment) {
      throw new AppError(404, "NOT_FOUND", "Payment not found.");
    }
    if (payment.status !== "awaiting_receipt") {
      throw new AppError(409, "PAYMENT_NOT_AWAITING_RECEIPT", "This payment can no longer accept a payment QR.");
    }

    let image;
    let mode;
    let expiresAt;
    if (khqrService.hasDynamicKhqrSettings()) {
      image = await khqrService.generatePaymentKhqr({
        paymentId: req.params.id,
        amountUsd: payment.amount
      });
      mode = "dynamic";
      expiresAt = image.expiresAt;
    } else {
      image = await readKhqrImage();
      mode = "static";
    }

    const responseHeaders = {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-KHQR-Mode": mode
    };
    if (expiresAt) {
      responseHeaders["X-KHQR-Expires-At"] = String(expiresAt);
    }
    if (image.amountUsd) {
      responseHeaders["X-KHQR-Amount"] = String(image.amountUsd);
    }
    if (image.currency) {
      responseHeaders["X-KHQR-Currency"] = String(image.currency);
    }
    if (image.merchantName) {
      responseHeaders["X-KHQR-Merchant"] = String(image.merchantName);
    }
    if (image.billNumber) {
      responseHeaders["X-KHQR-Bill-Number"] = String(image.billNumber);
    }
    res.set(responseHeaders);
    return res.type(image.mimeType || "image/png").send(image.buffer);
  } catch (error) {
    return next(error);
  }
}

async function createCheckout(req, res, next) {
  let connection;
  try {
    await ensurePaymentConfigured();
    const { planCode, months, intent } = req.body;
    if (!validPeriods.has(months)) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a billing period of 1, 12, or 24 months.", {
        months: "Choose 1, 12, or 24 months."
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    await connection.execute("SELECT id FROM dorms WHERE id = ? FOR UPDATE", [req.user.dormId]);

    const [pendingRows] = await connection.execute(
      `SELECT id FROM payments
       WHERE dorm_id = ? AND status IN ('awaiting_receipt', 'pending_review')
       LIMIT 1 FOR UPDATE`,
      [req.user.dormId]
    );
    if (pendingRows[0]) {
      throw new AppError(409, "PAYMENT_PENDING", "Finish or wait for review of your current payment before starting another.");
    }

    const [currentRows] = await connection.execute(
      `SELECT subscriptions.id, subscriptions.plan_id, subscriptions.price_paid,
              subscriptions.starts_at, subscriptions.ends_at, subscriptions.state,
              plans.max_students, plans.max_technicians,
              plans.can_use_branding, plans.can_custom_primary_color,
              plans.can_use_cost_reports, plans.can_export_csv,
              plans.can_hide_powered_by
       FROM subscriptions
       JOIN plans ON plans.id = subscriptions.plan_id
       WHERE subscriptions.dorm_id = ?
         AND subscriptions.state IN ('trial', 'active', 'past_due')
         AND subscriptions.starts_at <= UTC_TIMESTAMP()
         AND subscriptions.ends_at > UTC_TIMESTAMP()
       ORDER BY subscriptions.starts_at DESC, subscriptions.id DESC
       LIMIT 1 FOR UPDATE`,
      [req.user.dormId]
    );
    const current = currentRows[0] || null;
    let renewalSubscription = current;
    if (intent === "renewal" && !renewalSubscription) {
      const [pastDueRows] = await connection.execute(
        `SELECT id, plan_id, state, ends_at
         FROM subscriptions
         WHERE dorm_id = ? AND state = 'past_due'
         ORDER BY ends_at DESC, id DESC
         LIMIT 1 FOR UPDATE`,
        [req.user.dormId]
      );
      renewalSubscription = pastDueRows[0] || null;
    }
    const [planRows] = await connection.execute(
      `SELECT plans.id, plans.code, plans.name, plans.trial_days,
              plans.max_students, plans.max_technicians,
              plans.can_use_branding, plans.can_custom_primary_color,
              plans.can_use_cost_reports, plans.can_export_csv,
              plans.can_hide_powered_by, plan_prices.price_usd
       FROM plans
       JOIN plan_prices
         ON plan_prices.plan_id = plans.id
        AND plan_prices.months = ?
        AND plan_prices.active = 1
       WHERE plans.code = ? AND plans.active = 1
       LIMIT 1`,
      [months, planCode]
    );
    const plan = planRows[0];
    if (!plan || Number(plan.trial_days) > 0) {
      throw new AppError(400, "PLAN_UNAVAILABLE", "Choose an available paid plan and billing period.");
    }

    if (intent === "downgrade") {
      if (!current || !["active", "past_due"].includes(current.state)) {
        throw new AppError(409, "DOWNGRADE_NOT_AVAILABLE", "Downgrades require an active paid subscription.");
      }
      const isLower = Number(plan.max_students) < Number(current.max_students)
        || Number(plan.max_technicians) < Number(current.max_technicians)
        || (
          Boolean(current.can_custom_primary_color) && !Boolean(plan.can_custom_primary_color)
        )
        || (
          Boolean(current.can_use_cost_reports) && !Boolean(plan.can_use_cost_reports)
        )
        || (
          Boolean(current.can_export_csv) && !Boolean(plan.can_export_csv)
        )
        || (
          Boolean(current.can_hide_powered_by) && !Boolean(plan.can_hide_powered_by)
        );
      if (!isLower) {
        throw new AppError(400, "PLAN_NOT_A_DOWNGRADE", "Choose a plan with lower limits or fewer features.");
      }
      const [usageRows] = await connection.execute(
        `SELECT
           (SELECT COUNT(*) FROM users
            WHERE dorm_id = ? AND role = 'student' AND is_active = 1) AS active_students,
           (SELECT COUNT(*) FROM users
            WHERE dorm_id = ? AND role = 'technician' AND is_active = 1) AS active_technicians`,
        [req.user.dormId, req.user.dormId]
      );
      const usage = usageRows[0];
      if (
        Number(usage.active_students) > Number(plan.max_students)
        || Number(usage.active_technicians) > Number(plan.max_technicians)
      ) {
        throw new AppError(
          409,
          "PLAN_LIMIT_REACHED",
          `You currently have ${usage.active_students} active students and ${usage.active_technicians} active technicians. Remove or deactivate accounts until usage fits the ${plan.name} limits.`,
          {
            activeStudents: Number(usage.active_students),
            activeTechnicians: Number(usage.active_technicians),
            maxStudents: Number(plan.max_students),
            maxTechnicians: Number(plan.max_technicians),
            upgradeUrl: "/staff/accounts.html"
          }
        );
      }
      await connection.execute(
        `UPDATE subscriptions
         SET downgrade_plan_id = ?, downgrade_months = ?, downgrade_requested_at = UTC_TIMESTAMP()
         WHERE id = ? AND dorm_id = ? AND state IN ('active', 'past_due')`,
        [plan.id, months, current.id, req.user.dormId]
      );
      await connection.commit();
      return res.status(200).json({
        message: `The downgrade to ${plan.name} is scheduled for the end of the current period.`,
        planCode: plan.code,
        planName: plan.name,
        months,
        startsAt: current.ends_at ? toIsoDate(current.ends_at) : null,
        status: "scheduled"
      });
    }

    if (intent === "new" && current) {
      throw new AppError(409, "SUBSCRIPTION_EXISTS", "Choose renew or upgrade for your current plan.");
    }
    const renewalEndTime = renewalSubscription
      ? new Date(renewalSubscription.ends_at).getTime()
      : 0;
    const nowMs = Date.now();
    if (intent === "renewal" && (
      !renewalSubscription
      || !["active", "past_due"].includes(renewalSubscription.state)
      || Number(renewalSubscription.plan_id) !== Number(plan.id)
      || (
        renewalEndTime > nowMs
        && renewalEndTime - nowMs > 30 * 86400000
      )
      || (
        renewalSubscription.state === "past_due"
        && renewalEndTime + 7 * 86400000 <= nowMs
      )
    )) {
      throw new AppError(409, "RENEWAL_NOT_AVAILABLE", "Renewal is available within 30 days before the end date or during the seven-day grace period.");
    }
    if (intent === "upgrade") {
      if (!current || !["trial", "active", "past_due"].includes(current.state)) {
        throw new AppError(409, "UPGRADE_NOT_AVAILABLE", "An active or trial subscription is required to upgrade.");
      }
      const hasUpgrade = Number(plan.max_students) > Number(current.max_students)
        || Number(plan.max_technicians) > Number(current.max_technicians)
        || (
          Boolean(plan.can_custom_primary_color) && !Boolean(current.can_custom_primary_color)
        )
        || (
          Boolean(plan.can_use_cost_reports) && !Boolean(current.can_use_cost_reports)
        )
        || (
          Boolean(plan.can_export_csv) && !Boolean(current.can_export_csv)
        )
        || (
          Boolean(plan.can_hide_powered_by) && !Boolean(current.can_hide_powered_by)
        );
      if (!hasUpgrade) {
        throw new AppError(400, "PLAN_NOT_AN_UPGRADE", "Choose a plan with higher limits or more features.");
      }
    }

    const listPriceCents = priceToCents(plan.price_usd);
    const now = new Date();
    const creditCents = intent === "upgrade" && current.state !== "trial"
      ? unusedCreditCents(current.price_paid, current.starts_at, current.ends_at, now)
      : 0;
    const amountCents = Math.max(0, listPriceCents - creditCents);
    if (amountCents <= 0) {
      throw new AppError(400, "NO_PAYMENT_DUE", "No payment is due for this change. Contact DormFix for help.");
    }

    const previousSubscriptionId = intent === "renewal"
      ? renewalSubscription.id
      : current
        ? current.id
        : null;
    const [subscriptionResult] = await connection.execute(
      `INSERT INTO subscriptions (dorm_id, plan_id, months, price_paid, state)
       VALUES (?, ?, ?, 0, 'pending_payment')`,
      [req.user.dormId, plan.id, months]
    );
    const [paymentResult] = await connection.execute(
      `INSERT INTO payments (
         dorm_id, subscription_id, previous_subscription_id, plan_id,
         intent, months, amount, credit_amount, status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_receipt')`,
      [
        req.user.dormId,
        subscriptionResult.insertId,
        previousSubscriptionId,
        plan.id,
        intent,
        months,
        centsToUsd(amountCents),
        centsToUsd(creditCents)
      ]
    );
    await connection.commit();
    return res.status(201).json({
      paymentId: paymentResult.insertId,
      subscriptionId: subscriptionResult.insertId,
      planCode: plan.code,
      planName: plan.name,
      months,
      intent,
      listPriceUsd: centsToUsd(listPriceCents),
      creditUsd: centsToUsd(creditCents),
      amountUsd: centsToUsd(amountCents),
      status: "awaiting_receipt"
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back checkout:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function removeReceiptFile(fileName) {
  if (!fileName) {
    return;
  }
  try {
    await fs.unlink(path.join(paymentReceiptDirectory(), fileName));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error("Could not remove an uncommitted payment receipt:", error);
    }
  }
}

async function submitReceipt(req, res, next) {
  let connection;
  let receiptFileName;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [paymentRows] = await connection.execute(
      `SELECT payments.id, payments.amount, payments.status, payments.months,
              plans.name AS plan_name, dorms.name AS dorm_name,
              users.name AS manager_name, users.email, users.email_verified_at
       FROM payments
       JOIN plans ON plans.id = payments.plan_id
       JOIN dorms ON dorms.id = payments.dorm_id
       JOIN users ON users.dorm_id = payments.dorm_id AND users.role = 'manager'
       WHERE payments.id = ? AND payments.dorm_id = ?
       ORDER BY users.id
       LIMIT 1 FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const payment = paymentRows[0];
    if (!payment) {
      throw new AppError(404, "NOT_FOUND", "Payment not found.");
    }
    if (payment.status !== "awaiting_receipt") {
      throw new AppError(409, "PAYMENT_NOT_AWAITING_RECEIPT", "This payment can no longer accept a receipt.");
    }

    const directory = paymentReceiptDirectory();
    await fs.mkdir(directory, { recursive: true });
    receiptFileName = `${randomBytes(16).toString("hex")}.${req.validatedReceipt.detectedExtension}`;
    await fs.writeFile(
      path.join(directory, receiptFileName),
      req.validatedReceipt.buffer,
      { flag: "wx", mode: 0o600 }
    );
    await connection.execute(
      `UPDATE payments
       SET receipt_file = ?, receipt_mime_type = ?, status = 'pending_review'
       WHERE id = ? AND dorm_id = ? AND status = 'awaiting_receipt'`,
      [receiptFileName, req.validatedReceipt.detectedMimeType, req.params.id, req.user.dormId]
    );
    if (payment.email_verified_at) {
      await emailService.sendPaymentReceivedEmail({
        to: payment.email,
        managerName: payment.manager_name,
        planName: payment.plan_name,
        amountUsd: Number(payment.amount)
      });
    }
    await connection.commit();
    return res.status(202).json({
      message: "Your receipt was sent. DormFix will review the payment and email you with an update.",
      paymentId: payment.id,
      status: "pending_review"
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back receipt upload:", rollbackError);
      }
    }
    await removeReceiptFile(receiptFileName);
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function cancelAtPeriodEnd(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id, state, ends_at, cancel_at_period_end
       FROM subscriptions
       WHERE dorm_id = ?
         AND state IN ('trial', 'active', 'past_due')
         AND starts_at <= UTC_TIMESTAMP()
         AND ends_at > UTC_TIMESTAMP()
       ORDER BY starts_at DESC, id DESC
       LIMIT 1 FOR UPDATE`,
      [req.user.dormId]
    );
    const subscription = rows[0];
    if (!subscription) {
      throw new AppError(404, "SUBSCRIPTION_NOT_FOUND", "There is no current subscription to cancel.");
    }
    if (!subscription.cancel_at_period_end) {
      await connection.execute(
        "UPDATE subscriptions SET cancel_at_period_end = 1 WHERE id = ? AND dorm_id = ?",
        [subscription.id, req.user.dormId]
      );
    }
    await connection.commit();
    return res.json({
      message: "Your subscription will end on its current end date. Your dorm data will not be deleted.",
      endsAt: toIsoDate(rows[0].ends_at),
      cancelAtPeriodEnd: true
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back subscription cancellation:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listPlatformPayments(req, res, next) {
  try {
    const status = req.query.status || "pending_review";
    const [rows] = await db.execute(
      `SELECT payments.id, payments.dorm_id, payments.subscription_id,
              payments.plan_id, payments.intent, payments.months,
              payments.amount, payments.credit_amount, payments.method,
              payments.status, payments.reject_reason, payments.receipt_file,
              payments.created_at, dorms.name AS dorm_name, dorms.slug AS dorm_slug,
              plans.name AS plan_name, users.name AS manager_name, users.email
       FROM payments
       JOIN dorms ON dorms.id = payments.dorm_id
       JOIN plans ON plans.id = payments.plan_id
       LEFT JOIN users ON users.id = (
         SELECT manager.id
         FROM users manager
         WHERE manager.dorm_id = dorms.id AND manager.role = 'manager'
         ORDER BY manager.id ASC
         LIMIT 1
       )
       WHERE payments.status = ?
       ORDER BY payments.created_at ASC, payments.id ASC
       LIMIT 100`,
      [status]
    );
    return res.json({
      data: rows.map((row) => ({
        id: row.id,
        dormId: row.dorm_id,
        dormName: row.dorm_name,
        dormSlug: row.dorm_slug,
        managerName: row.manager_name,
        email: row.email,
        planName: row.plan_name,
        intent: row.intent,
        months: row.months,
        amountUsd: Number(row.amount),
        creditUsd: Number(row.credit_amount),
        method: row.method,
        status: row.status,
        rejectionReason: row.reject_reason,
        receiptAvailable: Boolean(row.receipt_file),
        createdAt: toIsoDate(row.created_at)
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function sendPaymentReceipt(req, res, next) {
  try {
    const managerScope = req.user.role === "manager"
      ? " AND dorm_id = ?"
      : "";
    const parameters = req.user.role === "manager"
      ? [req.params.id, req.user.dormId]
      : [req.params.id];
    const [rows] = await db.execute(
      `SELECT receipt_file, receipt_mime_type
       FROM payments WHERE id = ?${managerScope} LIMIT 1`,
      parameters
    );
    const payment = rows[0];
    if (!payment || !payment.receipt_file) {
      return next(new AppError(404, "NOT_FOUND", "Payment receipt not found."));
    }
    if (!/^[a-f0-9]{32}\.(jpg|png)$/.test(payment.receipt_file)) {
      throw new Error("Payment receipt file name is invalid.");
    }
    const buffer = await fs.readFile(
      path.join(paymentReceiptDirectory(), payment.receipt_file)
    );
    res.set({
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    });
    return res.type(payment.receipt_mime_type).send(buffer);
  } catch (error) {
    if (error.code === "ENOENT") {
      return next(new AppError(404, "NOT_FOUND", "Payment receipt not found."));
    }
    return next(error);
  }
}

async function reviewPayment(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [paymentRows] = await connection.execute(
      `SELECT payments.*, plans.name AS plan_name,
              dorms.name AS dorm_name, dorms.slug AS dorm_slug,
              users.name AS manager_name, users.email, users.email_verified_at
       FROM payments
       JOIN plans ON plans.id = payments.plan_id
       JOIN dorms ON dorms.id = payments.dorm_id
       JOIN users ON users.dorm_id = dorms.id AND users.role = 'manager'
       WHERE payments.id = ?
       ORDER BY users.id
       LIMIT 1 FOR UPDATE`,
      [req.params.id]
    );
    const payment = paymentRows[0];
    if (!payment) {
      throw new AppError(404, "NOT_FOUND", "Payment not found.");
    }
    if (payment.status !== "pending_review" || !payment.receipt_file) {
      throw new AppError(409, "PAYMENT_ALREADY_REVIEWED", "This payment is no longer waiting for review.");
    }

    const { status, rejectReason } = req.body;
    if (status === "approved") {
      const [subscriptionRows] = await connection.execute(
        `SELECT id, state, starts_at, ends_at
         FROM subscriptions
         WHERE id = ? AND dorm_id = ?
         LIMIT 1 FOR UPDATE`,
        [payment.subscription_id, payment.dorm_id]
      );
      const subscription = subscriptionRows[0];
      if (!subscription || subscription.state !== "pending_payment") {
        throw new AppError(409, "SUBSCRIPTION_NOT_PENDING", "This payment no longer has a pending subscription.");
      }

      let startsAt = new Date();
      if (payment.intent === "renewal") {
        if (!payment.previous_subscription_id) {
          throw new Error("A renewal payment must reference its previous subscription.");
        }
        const [previousRows] = await connection.execute(
          `SELECT ends_at FROM subscriptions
           WHERE id = ? AND dorm_id = ?
           LIMIT 1 FOR UPDATE`,
          [payment.previous_subscription_id, payment.dorm_id]
        );
        if (!previousRows[0]) {
          throw new AppError(409, "SUBSCRIPTION_NOT_FOUND", "The subscription to renew could not be found.");
        }
        const previousEnd = new Date(previousRows[0].ends_at);
        if (previousEnd > startsAt) {
          startsAt = previousEnd;
        }
      } else if (payment.intent === "upgrade" && payment.previous_subscription_id) {
        const [previousRows] = await connection.execute(
          `SELECT state, ends_at FROM subscriptions
           WHERE id = ? AND dorm_id = ?
             AND state IN ('trial', 'active', 'past_due')
           LIMIT 1 FOR UPDATE`,
          [payment.previous_subscription_id, payment.dorm_id]
        );
        const previousSubscription = previousRows[0];
        if (!previousSubscription) {
          throw new AppError(409, "SUBSCRIPTION_NOT_FOUND", "The subscription to upgrade could not be found.");
        }
        const previousEnd = new Date(previousSubscription.ends_at);
        if (previousSubscription.state === "trial" && previousEnd > startsAt) {
          startsAt = previousEnd;
        } else {
          await connection.execute(
            `UPDATE subscriptions
             SET state = 'cancelled', cancel_at_period_end = 0, ends_at = UTC_TIMESTAMP()
             WHERE id = ? AND dorm_id = ?`,
            [payment.previous_subscription_id, payment.dorm_id]
          );
        }
      }
      const endsAt = addUtcMonths(startsAt, Number(payment.months));
      await connection.execute(
        `UPDATE subscriptions
         SET state = 'active', price_paid = ?, starts_at = ?, ends_at = ?
         WHERE id = ? AND dorm_id = ? AND state = 'pending_payment'`,
        [
          payment.amount,
          formatSqlDate(startsAt),
          formatSqlDate(endsAt),
          payment.subscription_id,
          payment.dorm_id
        ]
      );
      if (payment.email_verified_at) {
        await emailService.sendPaymentDecisionEmail({
          approved: true,
          to: payment.email,
          managerName: payment.manager_name,
          dormName: payment.dorm_name,
          planName: payment.plan_name,
          amountUsd: Number(payment.amount),
          endsAt
        });
      }
    } else {
      const now = new Date();
      await connection.execute(
        `UPDATE subscriptions
         SET state = 'cancelled', cancel_at_period_end = 0, starts_at = ?, ends_at = ?
         WHERE id = ? AND dorm_id = ? AND state = 'pending_payment'`,
        [
          formatSqlDate(now),
          formatSqlDate(now),
          payment.subscription_id,
          payment.dorm_id
        ]
      );
      if (payment.email_verified_at) {
        await emailService.sendPaymentDecisionEmail({
          approved: false,
          to: payment.email,
          managerName: payment.manager_name,
          dormName: payment.dorm_name,
          planName: payment.plan_name,
          amountUsd: Number(payment.amount),
          rejectReason
        });
      }
    }
    await connection.execute(
      `UPDATE payments
       SET status = ?, reject_reason = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()
       WHERE id = ? AND status = 'pending_review'`,
      [status, status === "rejected" ? rejectReason : null, req.user.id, req.params.id]
    );
    await connection.commit();
    return res.json({
      message: status === "approved"
        ? "Payment approved and the subscription is active."
        : "Payment rejected. The dorm manager has been emailed.",
      paymentId: Number(req.params.id),
      status
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back payment review:", rollbackError);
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
  cancelAtPeriodEnd,
  createCheckout,
  getBilling,
  getKhqr,
  getPaymentKhqr,
  listPlatformPayments,
  reviewPayment,
  sendPaymentReceipt,
  submitReceipt
};
