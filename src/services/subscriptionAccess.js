const db = require("../config/db");

const gracePeriodDays = 7;

async function canWriteToDorm(dormId) {
  const [rows] = await db.execute(
    `SELECT COUNT(*) AS subscription_count,
            MAX(CASE
              WHEN state IN ('trial', 'active', 'past_due')
                AND starts_at <= UTC_TIMESTAMP()
                AND ends_at > UTC_TIMESTAMP() THEN 1
              ELSE 0
            END) AS has_current,
            MAX(CASE
              WHEN state IN ('trial', 'active', 'past_due')
                AND cancel_at_period_end = 0
                AND ends_at <= UTC_TIMESTAMP()
                AND DATE_ADD(ends_at, INTERVAL ? DAY) > UTC_TIMESTAMP() THEN 1
              ELSE 0
            END) AS within_grace
     FROM subscriptions
     WHERE dorm_id = ?`,
    [gracePeriodDays, dormId]
  );
  const subscription = rows[0];
  return !(
    Number(subscription.subscription_count) > 0
    && !Number(subscription.has_current)
    && !Number(subscription.within_grace)
  );
}

module.exports = { canWriteToDorm, gracePeriodDays };
