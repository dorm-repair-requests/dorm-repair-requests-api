const db = require("../config/db");
const { gracePeriodDays } = require("../services/subscriptionAccess");
const AppError = require("../utils/AppError");
const { toIsoDate } = require("../utils/dates");

const reportTypes = new Set(["revenue_payments", "dorm_subscription", "plan_usage"]);

function reportDateRange(query) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const defaultStart = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth() - 11,
    1
  )).toISOString().slice(0, 10);
  const from = query.from || defaultStart;
  const to = query.to || today;
  if (from > to) {
    throw new AppError(400, "VALIDATION_ERROR", "The start date must be on or before the end date.", {
      from: "Choose a date on or before the end date."
    });
  }
  return { from, to };
}

function countMap(rows, key) {
  return rows.map((row) => ({
    [key]: row[key],
    count: Number(row.count)
  }));
}

async function loadPlatformReports({ from, to }) {
  const rangeParameters = [from, to];
  const [
    [revenueRows],
    [monthlyRevenueRows],
    [monthlyPaymentStatusRows],
    [dormStatusRows],
    [subscriptionStateRows],
    [dormGrowthRows],
    [subscriptionGrowthRows],
    [expiryRows],
    [cancellationRows],
    [scheduledCancellationRows],
    [planUsageRows]
  ] = await Promise.all([
    db.execute(
      `SELECT COUNT(*) AS approved_count, COALESCE(SUM(amount), 0) AS approved_usd
       FROM payments
       WHERE status = 'approved'
         AND reviewed_at >= ?
         AND reviewed_at < DATE_ADD(?, INTERVAL 1 DAY)`,
      rangeParameters
    ),
    db.execute(
      `SELECT DATE_FORMAT(reviewed_at, '%Y-%m') AS month,
              COUNT(*) AS approved_count, COALESCE(SUM(amount), 0) AS approved_usd
       FROM payments
       WHERE status = 'approved'
         AND reviewed_at >= ?
         AND reviewed_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE_FORMAT(reviewed_at, '%Y-%m')
       ORDER BY month`,
      rangeParameters
    ),
    db.execute(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, status, COUNT(*) AS count
       FROM payments
       WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m'), status
       ORDER BY month, status`,
      rangeParameters
    ),
    db.execute("SELECT status, COUNT(*) AS count FROM dorms GROUP BY status"),
    db.execute("SELECT state, COUNT(*) AS count FROM subscriptions GROUP BY state"),
    db.execute(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count
       FROM dorms
       WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m')
       ORDER BY month`,
      rangeParameters
    ),
    db.execute(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month, COUNT(*) AS count
       FROM subscriptions
       WHERE created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE_FORMAT(created_at, '%Y-%m')
       ORDER BY month`,
      rangeParameters
    ),
    db.execute(
      `SELECT DATE_FORMAT(ends_at, '%Y-%m') AS month, COUNT(*) AS count
       FROM subscriptions
       WHERE state = 'expired'
         AND ends_at >= ? AND ends_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE_FORMAT(ends_at, '%Y-%m')
       ORDER BY month`,
      rangeParameters
    ),
    db.execute(
      `SELECT DATE_FORMAT(ends_at, '%Y-%m') AS month, COUNT(*) AS count
       FROM subscriptions
       WHERE state = 'cancelled'
         AND ends_at >= ? AND ends_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE_FORMAT(ends_at, '%Y-%m')
       ORDER BY month`,
      rangeParameters
    ),
    db.execute(
      `SELECT COUNT(*) AS count
       FROM subscriptions
       WHERE cancel_at_period_end = 1
         AND state IN ('trial', 'active', 'past_due')
         AND ends_at > UTC_TIMESTAMP()`
    ),
    db.execute(
      `SELECT dorms.id, dorms.name, dorms.slug, dorms.status,
              current_subscription.state AS subscription_state,
              current_subscription.ends_at AS subscription_ends_at,
              current_subscription.cancel_at_period_end,
              plans.name AS plan_name, plans.max_students, plans.max_technicians,
              (SELECT COUNT(*) FROM users
               WHERE users.dorm_id = dorms.id AND users.role = 'student'
                 AND users.is_active = 1) AS active_students,
              (SELECT COUNT(*) FROM users
               WHERE users.dorm_id = dorms.id AND users.role = 'technician'
                 AND users.is_active = 1) AS active_technicians
       FROM dorms
       LEFT JOIN subscriptions current_subscription
         ON current_subscription.id = (
           SELECT subscription.id
           FROM subscriptions subscription
           WHERE subscription.dorm_id = dorms.id
             AND subscription.state IN ('trial', 'active', 'past_due')
             AND subscription.starts_at <= UTC_TIMESTAMP()
             AND DATE_ADD(subscription.ends_at, INTERVAL ${gracePeriodDays} DAY) > UTC_TIMESTAMP()
           ORDER BY subscription.ends_at DESC, subscription.id DESC
           LIMIT 1
         )
       LEFT JOIN plans ON plans.id = current_subscription.plan_id
       ORDER BY dorms.name, dorms.id`
    )
  ]);

  return {
    from,
    to,
    revenuePayments: {
      approvedRevenueUsd: Number(revenueRows[0]?.approved_usd || 0),
      approvedPaymentCount: Number(revenueRows[0]?.approved_count || 0),
      pendingReviewCount: Number(
        monthlyPaymentStatusRows
          .filter((row) => row.status === "pending_review")
          .reduce((total, row) => total + Number(row.count), 0)
      ),
      rejectedPaymentCount: Number(
        monthlyPaymentStatusRows
          .filter((row) => row.status === "rejected")
          .reduce((total, row) => total + Number(row.count), 0)
      ),
      monthlyRevenue: monthlyRevenueRows.map((row) => ({
        month: row.month,
        approvedCount: Number(row.approved_count),
        approvedUsd: Number(row.approved_usd)
      })),
      monthlyPaymentStatuses: monthlyPaymentStatusRows.map((row) => ({
        month: row.month,
        status: row.status,
        count: Number(row.count)
      }))
    },
    dormSubscription: {
      dormsByStatus: countMap(dormStatusRows, "status"),
      subscriptionsByState: countMap(subscriptionStateRows, "state"),
      dormGrowthMonthly: dormGrowthRows.map((row) => ({
        month: row.month,
        count: Number(row.count)
      })),
      subscriptionGrowthMonthly: subscriptionGrowthRows.map((row) => ({
        month: row.month,
        count: Number(row.count)
      })),
      expiriesMonthly: expiryRows.map((row) => ({
        month: row.month,
        count: Number(row.count)
      })),
      cancellationsMonthly: cancellationRows.map((row) => ({
        month: row.month,
        count: Number(row.count)
      })),
      scheduledCancellationCount: Number(scheduledCancellationRows[0]?.count || 0)
    },
    planUsage: planUsageRows.map((row) => ({
      dormId: Number(row.id),
      dormName: row.name,
      dormSlug: row.slug,
      dormStatus: row.status,
      planName: row.plan_name || null,
      subscriptionState: row.subscription_state || null,
      subscriptionEndsAt: toIsoDate(row.subscription_ends_at),
      cancelAtPeriodEnd: Boolean(Number(row.cancel_at_period_end)),
      activeStudents: Number(row.active_students),
      maxStudents: row.max_students == null ? null : Number(row.max_students),
      activeTechnicians: Number(row.active_technicians),
      maxTechnicians: row.max_technicians == null ? null : Number(row.max_technicians)
    }))
  };
}

function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[\t\r\n ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function reportCsvRows(report, data) {
  if (report === "revenue_payments") {
    return [
      ["metric", "month", "status", "count", "approved_usd"],
      ...data.revenuePayments.monthlyRevenue.map((row) => [
        "approved_revenue", row.month, "approved", row.approvedCount, row.approvedUsd
      ]),
      ...data.revenuePayments.monthlyPaymentStatuses.map((row) => [
        "payment_status", row.month, row.status, row.count, ""
      ])
    ];
  }
  if (report === "dorm_subscription") {
    return [
      ["metric", "period", "status", "count"],
      ...data.dormSubscription.dormsByStatus.map((row) => [
        "dorm_status", "", row.status, row.count
      ]),
      ...data.dormSubscription.subscriptionsByState.map((row) => [
        "subscription_state", "", row.state, row.count
      ]),
      ...data.dormSubscription.dormGrowthMonthly.map((row) => [
        "new_dorms", row.month, "", row.count
      ]),
      ...data.dormSubscription.subscriptionGrowthMonthly.map((row) => [
        "new_subscriptions", row.month, "", row.count
      ]),
      ...data.dormSubscription.expiriesMonthly.map((row) => [
        "expired_subscriptions", row.month, "expired", row.count
      ]),
      ...data.dormSubscription.cancellationsMonthly.map((row) => [
        "cancelled_subscriptions", row.month, "cancelled", row.count
      ]),
      ["scheduled_cancellations", "", "scheduled", data.dormSubscription.scheduledCancellationCount]
    ];
  }
  if (report === "plan_usage") {
    return [
      [
        "dorm_id", "dorm_name", "dorm_slug", "dorm_status", "plan",
        "subscription_state", "subscription_ends_at", "cancel_at_period_end",
        "active_students", "max_students", "active_technicians", "max_technicians"
      ],
      ...data.planUsage.map((row) => [
        row.dormId,
        row.dormName,
        row.dormSlug,
        row.dormStatus,
        row.planName,
        row.subscriptionState,
        row.subscriptionEndsAt,
        row.cancelAtPeriodEnd,
        row.activeStudents,
        row.maxStudents,
        row.activeTechnicians,
        row.maxTechnicians
      ])
    ];
  }
  throw new AppError(400, "VALIDATION_ERROR", "Choose a supported report to export.");
}

async function getPlatformReports(req, res, next) {
  try {
    const range = reportDateRange(req.query);
    const data = await loadPlatformReports(range);
    return res.json({ data });
  } catch (error) {
    return next(error);
  }
}

async function exportPlatformReport(req, res, next) {
  try {
    const report = req.query.report;
    if (!reportTypes.has(report)) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a supported report to export.");
    }
    const range = reportDateRange(req.query);
    const data = await loadPlatformReports(range);
    const csv = reportCsvRows(report, data)
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    res.set("Content-Type", "text/csv; charset=utf-8");
    res.set(
      "Content-Disposition",
      `attachment; filename="dormfix-${report}-${range.from}-to-${range.to}.csv"`
    );
    res.set("Cache-Control", "no-store");
    return res.send(csv);
  } catch (error) {
    return next(error);
  }
}

module.exports = { exportPlatformReport, getPlatformReports };
