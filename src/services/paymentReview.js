const db = require("../config/db");
const emailService = require("./email");
const { addUtcMonths } = require("./paymentDates");
const AppError = require("../utils/AppError");

function formatSqlDate(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

async function reviewPaymentRecord({ paymentId, status, rejectReason, reviewerId }) {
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
      [paymentId]
    );
    const payment = paymentRows[0];
    if (!payment) {
      throw new AppError(404, "NOT_FOUND", "Payment not found.");
    }
    if (payment.status !== "pending_review" || !payment.receipt_file) {
      throw new AppError(409, "PAYMENT_ALREADY_REVIEWED", "This payment is no longer waiting for review.");
    }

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
      [status, status === "rejected" ? rejectReason : null, reviewerId, paymentId]
    );
    await connection.commit();
    return {
      paymentId: Number(paymentId),
      status,
      message: status === "approved"
        ? "Payment approved and the subscription is active."
        : "Payment rejected. The dorm manager has been emailed."
    };
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back payment review:", rollbackError);
      }
    }
    throw error;
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = { reviewPaymentRecord };
