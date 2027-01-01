const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const app = require("../src/app");
const db = require("../src/config/db");
const emailService = require("../src/services/email");

test("paid signup creates pending checkout immediately and verifies the manager", async () => {
  const previousExecute = db.execute;
  const previousGetConnection = db.getConnection;
  const previousSendVerificationEmail = emailService.sendVerificationEmail;
  const state = { tokenHash: null, verified: false, email: null, subscriptionId: null, paymentId: null };

  db.execute = async (sql, parameters = []) => {
    if (sql.includes("WHERE users.email = ?") && sql.includes("MAX(CASE")) {
      return [[], []];
    }
    throw new Error(`Unexpected paid signup query: ${sql}`);
  };
  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("MAX(CASE WHEN plans.trial_days")) {
        return [[], []];
      }
      if (sql.includes("FROM plans") && sql.includes("plan_prices.months = ?")) {
        return [[{ id: 3, code: "pro", trial_days: 0, price_usd: "180.00" }], []];
      }
      if (sql.includes("INSERT INTO dorms")) {
        return [{ insertId: 42 }, []];
      }
      if (sql.includes("INSERT INTO users")) {
        return [{ insertId: 17 }, []];
      }
      if (sql.includes("INSERT INTO subscriptions")) {
        state.subscriptionId = 88;
        return [{ insertId: 88 }, []];
      }
      if (sql.includes("INSERT INTO payments")) {
        state.paymentId = 201;
        return [{ insertId: 201 }, []];
      }
      if (sql.includes("SELECT id FROM users")) {
        return [[{ id: 17 }], []];
      }
      if (sql.includes("INSERT INTO email_tokens")) {
        state.tokenHash = parameters[1];
        return [{ insertId: 90 }, []];
      }
      if (sql.includes("FROM email_tokens") && sql.includes("LEFT JOIN subscriptions")) {
        return [[{
          token_id: 90,
          user_id: 17,
          dorm_slug: "maple-house",
          subscription_id: state.subscriptionId,
          subscription_state: "pending_payment",
          trial_days: 0,
          payment_id: state.paymentId
        }], []];
      }
      if (sql.includes("UPDATE users SET email_verified_at")) {
        state.verified = true;
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("SELECT UTC_TIMESTAMP()")) {
        return [[{ starts_at: new Date("2026-12-29T00:00:00Z") }], []];
      }
      return [{ affectedRows: 1 }, []];
    }
  });
  emailService.sendVerificationEmail = async (email) => {
    state.email = email;
  };

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const signupResponse = await fetch(`${baseUrl}/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        managerName: "Taylor Manager",
        loginName: "taylor.manager",
        email: "taylor@example.com",
        password: "DormFixStrongPassword123",
        dormName: "Maple House",
        planCode: "pro",
        months: 12
      })
    });
    assert.equal(signupResponse.status, 202);
    const signupBody = await signupResponse.json();
    assert.equal(signupBody.planCode, "pro");
    assert.equal(signupBody.months, 12);
    assert.equal(signupBody.subscriptionId, 88);
    assert.equal(signupBody.paymentId, 201);

    const token = new URL(state.email.verificationUrl).searchParams.get("token");
    const verifyResponse = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token })
    });
    assert.equal(verifyResponse.status, 200);
    const verifyBody = await verifyResponse.json();
    assert.equal(verifyBody.paidSignup, true);
    assert.equal(verifyBody.paymentId, 201);
    assert.equal(state.verified, true);
  } finally {
    db.execute = previousExecute;
    db.getConnection = previousGetConnection;
    emailService.sendVerificationEmail = previousSendVerificationEmail;
    server.close();
  }
});
