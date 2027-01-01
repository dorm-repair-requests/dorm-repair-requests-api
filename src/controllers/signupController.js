const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const config = require("../config/env");
const emailService = require("../services/email");
const { activatePendingTrial } = require("../services/signupActivation");
const { centsToUsd, priceToCents } = require("../services/paymentDates");
const AppError = require("../utils/AppError");
const { createEmailToken, hashEmailToken } = require("../utils/emailTokens");

function dormSlug(name) {
  const base = name.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70) || "dorm";
  return `${base}-${randomBytes(6).toString("hex")}`;
}

async function signup(req, res, next) {
  let connection;
  try {
    const managerName = req.body.managerName.trim();
    const loginName = req.body.loginName.trim();
    const email = req.body.email.trim().toLowerCase();
    const dormName = req.body.dormName.trim();
    const password = req.body.password;
    const passwordHash = await bcrypt.hash(password, 12);
    const token = createEmailToken();
    const tokenHash = hashEmailToken(token);
    const slug = dormSlug(dormName);
    const verificationUrl = new URL("/verify-email.html", config.appBaseUrl);
    verificationUrl.searchParams.set("token", token);

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [emailRows] = await connection.execute(
      `SELECT users.id,
              MAX(CASE WHEN plans.trial_days > 0
                AND subscriptions.state <> 'pending_payment' THEN 1 ELSE 0 END) AS used_trial
       FROM users
       LEFT JOIN subscriptions ON subscriptions.dorm_id = users.dorm_id
       LEFT JOIN plans ON plans.id = subscriptions.plan_id
       WHERE users.email = ?
       GROUP BY users.id
       LIMIT 1`,
      [email]
    );
    if (emailRows[0]) {
      throw new AppError(
        409,
        Number(emailRows[0].used_trial) > 0 ? "TRIAL_ALREADY_USED" : "EMAIL_ALREADY_REGISTERED",
        Number(emailRows[0].used_trial) > 0
          ? "A free trial has already been used with this email address."
          : "An account already uses this email address."
      );
    }

    const isTrial = req.body.planCode === "free_trial";
    const planQuery = isTrial
      ? `SELECT id, code, trial_days FROM plans
         WHERE code = 'free_trial' AND active = 1 LIMIT 1`
      : `SELECT plans.id, plans.code, plans.trial_days,
              plan_prices.price_usd
         FROM plans
         JOIN plan_prices
           ON plan_prices.plan_id = plans.id
          AND plan_prices.months = ?
          AND plan_prices.active = 1
         WHERE plans.code = ? AND plans.active = 1
           AND plans.trial_days = 0
         LIMIT 1`;
    const [planRows] = await connection.execute(
      planQuery,
      isTrial ? [] : [req.body.months || 12, req.body.planCode]
    );
    if (!planRows[0]) {
      throw isTrial
        ? new AppError(503, "PLAN_UNAVAILABLE", "The free trial is temporarily unavailable.")
        : new AppError(400, "PLAN_UNAVAILABLE", "This paid plan or billing period is not available.");
    }
    if (!isTrial && ![1, 12, 24].includes(req.body.months || 12)) {
      throw new AppError(400, "PLAN_UNAVAILABLE", "Choose 1, 12, or 24 months.");
    }
    const plan = planRows[0];

    const [dormResult] = await connection.execute(
      "INSERT INTO dorms (name, slug) VALUES (?, ?)",
      [dormName, slug]
    );
    const dormId = dormResult.insertId;
    await connection.execute(
      `INSERT INTO users (
         dorm_id, name, login, email, password_hash, role, is_active
       ) VALUES (?, ?, ?, ?, ?, 'manager', 0)`,
      [dormId, managerName, loginName, email, passwordHash]
    );
    const [userRows] = await connection.execute(
      "SELECT id FROM users WHERE dorm_id = ? AND email = ? LIMIT 1",
      [dormId, email]
    );
    if (!userRows[0]) {
      throw new Error("The new manager account could not be loaded.");
    }
    const userId = userRows[0].id;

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
    let subscriptionId = null;
    let paymentId = null;
    let paymentUploadToken = null;
    if (isTrial) {
      const [subscriptionResult] = await connection.execute(
        `INSERT INTO subscriptions (dorm_id, plan_id, months, price_paid, state)
         VALUES (?, ?, 1, 0, 'pending_payment')`,
        [dormId, plan.id]
      );
      subscriptionId = subscriptionResult.insertId;
    } else {
      const months = req.body.months || 12;
      const amountUsd = centsToUsd(priceToCents(plan.price_usd));
      const [subscriptionResult] = await connection.execute(
        `INSERT INTO subscriptions (dorm_id, plan_id, months, price_paid, state)
         VALUES (?, ?, ?, 0, 'pending_payment')`,
        [dormId, plan.id, months]
      );
      subscriptionId = subscriptionResult.insertId;
      const [paymentResult] = await connection.execute(
        `INSERT INTO payments (
           dorm_id, subscription_id, previous_subscription_id, plan_id,
           intent, months, amount, credit_amount, status
         ) VALUES (?, ?, NULL, ?, 'new', ?, ?, 0, 'awaiting_receipt')`,
        [dormId, subscriptionId, plan.id, months, amountUsd]
      );
      paymentId = paymentResult.insertId;
      paymentUploadToken = jwt.sign(
        {
          sub: String(paymentId),
          dormId: Number(dormId),
          purpose: "signup_payment"
        },
        config.jwtSecret,
        { expiresIn: "1h", algorithm: "HS256" }
      );
    }
    await connection.execute(
      `INSERT INTO email_tokens (user_id, type, token_hash, expires_at)
       VALUES (?, 'verify', ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))`,
      [userId, tokenHash]
    );
    await emailService.sendVerificationEmail({
      to: email,
      managerName,
      verificationUrl: verificationUrl.toString()
    });
    await connection.commit();

    return res.status(202).json({
      message: isTrial
        ? "Check your email to verify your address and activate your account."
        : "Your account is set up. Verify your email and upload your transfer receipt for review.",
      email,
      expiresInHours: 24,
      dormSlug: slug,
      subscriptionId,
      paymentId,
      paymentUploadToken,
      amountUsd: isTrial ? null : Number(plan.price_usd),
      planCode: plan.code,
      months: isTrial ? 1 : (req.body.months || 12)
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back sign-up:", rollbackError);
      }
    }
    if (error.code === "ER_DUP_ENTRY") {
      return next(new AppError(
        409,
        "EMAIL_ALREADY_REGISTERED",
        "An account or dorm already uses these details."
      ));
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function verifyEmail(req, res, next) {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [tokenRows] = await connection.execute(
      `SELECT email_tokens.id AS token_id, users.id AS user_id, users.dorm_id,
              dorms.slug AS dorm_slug,
              subscriptions.id AS subscription_id,
              subscriptions.state AS subscription_state,
              plans.trial_days,
              payments.id AS payment_id,
              payments.status AS payment_status
       FROM email_tokens
       JOIN users ON users.id = email_tokens.user_id
       JOIN dorms ON dorms.id = users.dorm_id
       LEFT JOIN subscriptions
         ON subscriptions.dorm_id = dorms.id
        AND subscriptions.state IN ('pending_payment', 'trial', 'active', 'past_due')
       LEFT JOIN plans ON plans.id = subscriptions.plan_id
       LEFT JOIN payments
         ON payments.subscription_id = subscriptions.id
        AND payments.status IN ('awaiting_receipt', 'pending_review', 'approved', 'rejected')
       WHERE email_tokens.token_hash = ?
         AND email_tokens.type = 'verify'
         AND email_tokens.used_at IS NULL
         AND email_tokens.expires_at > UTC_TIMESTAMP()
         AND users.email_verified_at IS NULL
       ORDER BY subscriptions.created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [hashEmailToken(req.body.token)]
    );
    const verification = tokenRows[0];
    if (!verification) {
      throw new AppError(
        400,
        "INVALID_VERIFICATION_TOKEN",
        "This verification link is invalid or has expired. Please sign up again."
      );
    }

    await connection.execute(
      "UPDATE email_tokens SET used_at = UTC_TIMESTAMP() WHERE id = ? AND used_at IS NULL",
      [verification.token_id]
    );
    await connection.execute(
      "UPDATE users SET email_verified_at = UTC_TIMESTAMP(), is_active = 1 WHERE id = ?",
      [verification.user_id]
    );
    const trialDays = Number(verification.trial_days || 0);
    const trialActive = Boolean(verification.subscription_id && trialDays > 0);
    if (verification.subscription_state === "pending_payment" && trialActive) {
      await activatePendingTrial(connection, verification.dorm_id);
    }
    await connection.commit();

    const paidSignup = !trialActive;
    const receiptSubmitted = ["pending_review", "approved", "rejected"].includes(
      verification.payment_status
    );
    const message = !paidSignup
      ? `Your email is verified. Your ${trialDays}-day free trial is ready.`
      : verification.payment_status === "pending_review"
        ? "Your email is verified. Your payment receipt is awaiting review."
        : verification.payment_status === "approved"
          ? "Your email is verified and your payment is approved. You can sign in now."
          : verification.payment_status === "rejected"
            ? "Your email is verified, but your payment was rejected. Sign in to start a new payment."
            : "Your email is verified. Sign in, then upload the payment receipt.";
    return res.json({
      message,
      dormSlug: verification.dorm_slug,
      paidSignup,
      receiptSubmitted,
      paymentId: verification.payment_id ? Number(verification.payment_id) : null,
      paymentStatus: verification.payment_status || null
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back email verification:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function resendVerification(req, res, next) {
  let connection;
  try {
    const email = req.body.email.trim().toLowerCase();
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [userRows] = await connection.execute(
      `SELECT users.id, users.name, users.email, dorms.slug AS dorm_slug
       FROM users
       JOIN dorms ON dorms.id = users.dorm_id
       WHERE users.email = ?
         AND users.email_verified_at IS NULL
       LIMIT 1
       FOR UPDATE`,
      [email]
    );
    const user = userRows[0];
    if (user) {
      const token = createEmailToken();
      const verificationUrl = new URL("/verify-email.html", config.appBaseUrl);
      verificationUrl.searchParams.set("token", token);
      await connection.execute(
        `UPDATE email_tokens SET used_at = UTC_TIMESTAMP()
         WHERE user_id = ? AND type = 'verify' AND used_at IS NULL`,
        [user.id]
      );
      await connection.execute(
        `INSERT INTO email_tokens (user_id, type, token_hash, expires_at)
         VALUES (?, 'verify', ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))`,
        [user.id, hashEmailToken(token)]
      );
      await emailService.sendVerificationEmail({
        to: user.email,
        managerName: user.name,
        verificationUrl: verificationUrl.toString()
      });
    }
    await connection.commit();
    return res.status(202).json({
      message: "If an account has an unverified email, a new verification link has been sent."
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back verification resend:", rollbackError);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

module.exports = { resendVerification, signup, verifyEmail };
