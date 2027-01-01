const AppError = require("../utils/AppError");

async function getAccountPlanLimit(executor, dormId) {
  const [subscriptionRows] = await executor.execute(
    `SELECT plans.code AS plan_code, plans.name AS plan_name,
            plans.max_students, plans.max_technicians
     FROM subscriptions
     JOIN plans ON plans.id = subscriptions.plan_id
     WHERE subscriptions.dorm_id = ?
       AND subscriptions.state IN ('trial', 'active', 'past_due')
     ORDER BY subscriptions.created_at DESC
     LIMIT 1`,
    [dormId]
  );
  return subscriptionRows[0] || null;
}

async function countActiveAccounts(executor, dormId, role) {
  const [rows] = await executor.execute(
    `SELECT COUNT(*) AS account_count
     FROM users
     WHERE dorm_id = ? AND role = ? AND is_active = 1`,
    [dormId, role]
  );
  return Number(rows[0]?.account_count || 0);
}

async function assertAccountLimit(executor, dormId, role) {
  if (!["student", "technician"].includes(role)) {
    return;
  }
  const limit = await getAccountPlanLimit(executor, dormId);
  if (!limit) {
    return;
  }
  const activeCount = await countActiveAccounts(executor, dormId, role);
  const maxActive = role === "student"
    ? Number(limit.max_students)
    : Number(limit.max_technicians);
  if (activeCount >= maxActive) {
    const accountName = role === "student" ? "student" : "technician";
    throw new AppError(
      409,
      "PLAN_LIMIT_REACHED",
      `This ${limit.plan_name} plan allows ${maxActive} active ${accountName}${maxActive === 1 ? "" : "s"}. Upgrade the plan before adding or activating another ${accountName}.`,
      {
        role,
        limit: maxActive,
        activeCount,
        upgradeUrl: "/staff/billing.html"
      }
    );
  }
}

module.exports = { assertAccountLimit, countActiveAccounts, getAccountPlanLimit };
