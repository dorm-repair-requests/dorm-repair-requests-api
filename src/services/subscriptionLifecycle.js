const db = require("../config/db");
const config = require("../config/env");
const emailService = require("./email");
const { addUtcMonths, priceToCents, centsToUsd } = require("./paymentDates");

const gracePeriodDays = 7;

async function transitionEndedSubscriptions() {
  const [rows] = await db.execute(
    `SELECT subscriptions.id
     FROM subscriptions
     WHERE subscriptions.state IN ('trial', 'active')
       AND subscriptions.ends_at <= UTC_TIMESTAMP()
       AND NOT EXISTS (
         SELECT 1 FROM payments
         WHERE payments.previous_subscription_id = subscriptions.id
           AND payments.intent = 'renewal'
           AND payments.status = 'approved'
       )`
  );
  let changed = 0;
  for (const row of rows) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [subscriptionRows] = await connection.execute(
        `SELECT id, dorm_id, state, cancel_at_period_end, ends_at
         FROM subscriptions WHERE id = ? LIMIT 1 FOR UPDATE`,
        [row.id]
      );
      const subscription = subscriptionRows[0];
      if (
        !subscription
        || !["trial", "active"].includes(subscription.state)
        || new Date(subscription.ends_at) > new Date()
      ) {
        await connection.rollback();
        continue;
      }
      const [currentRows] = await connection.execute(
        `SELECT id FROM subscriptions
         WHERE dorm_id = ? AND id <> ?
           AND state IN ('trial', 'active', 'past_due')
           AND starts_at <= UTC_TIMESTAMP()
           AND ends_at > UTC_TIMESTAMP()
         LIMIT 1 FOR UPDATE`,
        [subscription.dorm_id, subscription.id]
      );
      if (currentRows[0]) {
        await connection.commit();
        continue;
      }
      await connection.execute(
        `UPDATE subscriptions
         SET state = ?
         WHERE id = ? AND state IN ('trial', 'active')`,
        [
          subscription.cancel_at_period_end ? "cancelled" : "past_due",
          subscription.id
        ]
      );
      await connection.commit();
      changed += 1;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back subscription expiry:", rollbackError);
      }
      throw error;
    } finally {
      connection.release();
    }
  }
  return changed;
}

async function sendReminder(daysRemaining) {
  const eventType = `reminder_${daysRemaining}`;
  const annualOnly = daysRemaining === 30 ? "AND subscriptions.months >= 12" : "";
  const [rows] = await db.execute(
    `SELECT subscriptions.id, subscriptions.months, subscriptions.ends_at,
            dorms.name AS dorm_name, plans.name AS plan_name,
            users.name AS manager_name, users.email, users.email_verified_at
     FROM subscriptions
     JOIN dorms ON dorms.id = subscriptions.dorm_id
     JOIN plans ON plans.id = subscriptions.plan_id
     JOIN users ON users.dorm_id = dorms.id AND users.role = 'manager'
     WHERE subscriptions.state IN ('trial', 'active')
       AND subscriptions.ends_at IS NOT NULL
       AND subscriptions.cancel_at_period_end = 0
       AND DATE(subscriptions.ends_at) = DATE_ADD(UTC_DATE(), INTERVAL ? DAY)
       AND users.is_active = 1
       AND users.email IS NOT NULL
       AND users.email_verified_at IS NOT NULL
       ${annualOnly}
       AND NOT EXISTS (
         SELECT 1 FROM payments
         WHERE payments.previous_subscription_id = subscriptions.id
           AND payments.intent = 'renewal'
           AND payments.status = 'approved'
       )
     ORDER BY subscriptions.id`,
    [daysRemaining]
  );
  let sent = 0;
  for (const row of rows) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [eventResult] = await connection.execute(
        `INSERT IGNORE INTO subscription_email_events (subscription_id, event_type)
         VALUES (?, ?)`,
        [row.id, eventType]
      );
      if (!eventResult.affectedRows) {
        await connection.commit();
        continue;
      }
      await emailService.sendSubscriptionReminder({
        to: row.email,
        managerName: row.manager_name,
        planName: row.plan_name,
        daysRemaining,
        endsAt: new Date(row.ends_at)
      });
      await connection.commit();
      sent += 1;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back subscription reminder:", rollbackError);
      }
      throw error;
    } finally {
      connection.release();
    }
  }
  return sent;
}

async function expirePastDueSubscriptions() {
  const [rows] = await db.execute(
    `SELECT subscriptions.id
     FROM subscriptions
     WHERE subscriptions.state = 'past_due'
       AND DATE_ADD(subscriptions.ends_at, INTERVAL 7 DAY) <= UTC_TIMESTAMP()
       AND NOT EXISTS (
         SELECT 1 FROM payments
         WHERE payments.previous_subscription_id = subscriptions.id
           AND payments.intent = 'renewal'
           AND payments.status = 'approved'
       )
     ORDER BY subscriptions.id`
  );
  let expired = 0;
  for (const row of rows) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [subscriptionRows] = await connection.execute(
        `SELECT subscriptions.id, subscriptions.dorm_id,
                subscriptions.state, subscriptions.ends_at,
                dorms.name AS dorm_name, users.name AS manager_name,
                users.email, users.email_verified_at
         FROM subscriptions
         JOIN dorms ON dorms.id = subscriptions.dorm_id
         JOIN users ON users.dorm_id = dorms.id AND users.role = 'manager'
         WHERE subscriptions.id = ?
         ORDER BY users.id
         LIMIT 1 FOR UPDATE`,
        [row.id]
      );
      const subscription = subscriptionRows[0];
      if (
        !subscription
        || subscription.state !== "past_due"
        || new Date(subscription.ends_at).getTime() + gracePeriodDays * 86400000 > Date.now()
      ) {
        await connection.rollback();
        continue;
      }
      const [currentRows] = await connection.execute(
        `SELECT id FROM subscriptions
         WHERE dorm_id = ? AND id <> ?
           AND state IN ('trial', 'active', 'past_due')
           AND starts_at <= UTC_TIMESTAMP()
           AND ends_at > UTC_TIMESTAMP()
         LIMIT 1 FOR UPDATE`,
        [subscription.dorm_id, subscription.id]
      );
      if (currentRows[0]) {
        await connection.commit();
        continue;
      }
      await connection.execute(
        "UPDATE subscriptions SET state = 'expired' WHERE id = ? AND state = 'past_due'",
        [subscription.id]
      );
      if (subscription.email && subscription.email_verified_at) {
        const [eventResult] = await connection.execute(
          `INSERT IGNORE INTO subscription_email_events (subscription_id, event_type)
           VALUES (?, 'expired')`,
          [subscription.id]
        );
        if (eventResult.affectedRows) {
          await emailService.sendSubscriptionExpired({
            to: subscription.email,
            managerName: subscription.manager_name,
            dormName: subscription.dorm_name,
            billingUrl: new URL("/staff/billing.html", config.appBaseUrl).toString()
          });
        }
      }
      await connection.commit();
      expired += 1;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back expired subscription:", rollbackError);
      }
      throw error;
    } finally {
      connection.release();
    }
  }
  return expired;
}

async function applyScheduledDowngrades() {
  const [rows] = await db.execute(
    `SELECT subscriptions.id
     FROM subscriptions
     WHERE subscriptions.state IN ('trial', 'active')
       AND subscriptions.ends_at <= UTC_TIMESTAMP()
       AND subscriptions.downgrade_plan_id IS NOT NULL
     ORDER BY subscriptions.id`
  );
  let applied = 0;
  let skipped = 0;
  for (const row of rows) {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [subscriptionRows] = await connection.execute(
        `SELECT subscriptions.id, subscriptions.dorm_id, subscriptions.ends_at,
                subscriptions.downgrade_plan_id, subscriptions.downgrade_months,
                plans.max_students, plans.max_technicians
         FROM subscriptions
         LEFT JOIN plans ON plans.id = subscriptions.downgrade_plan_id
         WHERE subscriptions.id = ? AND subscriptions.state IN ('trial', 'active')
           AND subscriptions.ends_at <= UTC_TIMESTAMP()
           AND subscriptions.downgrade_plan_id IS NOT NULL
         LIMIT 1 FOR UPDATE`,
        [row.id]
      );
      const subscription = subscriptionRows[0];
      if (!subscription) {
        await connection.rollback();
        continue;
      }
      const [usageRows] = await connection.execute(
        `SELECT
           (SELECT COUNT(*) FROM users
            WHERE dorm_id = ? AND role = 'student' AND is_active = 1) AS active_students,
           (SELECT COUNT(*) FROM users
            WHERE dorm_id = ? AND role = 'technician' AND is_active = 1) AS active_technicians`,
        [subscription.dorm_id, subscription.dorm_id]
      );
      const usage = usageRows[0];
      if (
        !subscription.max_students
        || Number(usage.active_students) > Number(subscription.max_students)
        || Number(usage.active_technicians) > Number(subscription.max_technicians)
      ) {
        await connection.execute(
          `UPDATE subscriptions
           SET downgrade_plan_id = NULL, downgrade_months = NULL,
               downgrade_requested_at = NULL
           WHERE id = ?`,
          [subscription.id]
        );
        await connection.commit();
        skipped += 1;
        continue;
      }
      const [priceRows] = await connection.execute(
        `SELECT price_usd FROM plan_prices
         WHERE plan_id = ? AND months = ? AND active = 1
         LIMIT 1`,
        [subscription.downgrade_plan_id, subscription.downgrade_months]
      );
      if (!priceRows[0]) {
        await connection.rollback();
        skipped += 1;
        continue;
      }
      const startsAt = new Date(subscription.ends_at);
      const endsAt = addUtcMonths(startsAt, Number(subscription.downgrade_months));
      await connection.execute(
        `INSERT INTO subscriptions (
           dorm_id, plan_id, months, price_paid, state, starts_at, ends_at
         ) VALUES (?, ?, ?, ?, 'active', ?, ?)`,
        [
          subscription.dorm_id,
          subscription.downgrade_plan_id,
          subscription.downgrade_months,
          centsToUsd(priceToCents(priceRows[0].price_usd)),
          startsAt.toISOString().slice(0, 19).replace("T", " "),
          endsAt.toISOString().slice(0, 19).replace("T", " ")
        ]
      );
      await connection.execute(
        "UPDATE subscriptions SET state = 'expired' WHERE id = ?",
        [subscription.id]
      );
      await connection.commit();
      applied += 1;
    } catch (error) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back scheduled downgrade:", rollbackError);
      }
      throw error;
    } finally {
      connection.release();
    }
  }
  return { applied, skipped };
}

async function processBillingLifecycle() {
  const downgrades = await applyScheduledDowngrades();
  const transitioned = await transitionEndedSubscriptions();
  const reminders = {
    thirtyDays: await sendReminder(30),
    sevenDays: await sendReminder(7),
    oneDay: await sendReminder(1)
  };
  const expired = await expirePastDueSubscriptions();
  return { downgrades, transitioned, reminders, expired };
}

module.exports = { gracePeriodDays, processBillingLifecycle };
