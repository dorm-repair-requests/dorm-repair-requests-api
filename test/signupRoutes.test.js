const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const app = require("../src/app");
const db = require("../src/config/db");
const emailService = require("../src/services/email");

test("public plans and free-trial sign-up support one-time email verification", async () => {
  const previousExecute = db.execute;
  const previousGetConnection = db.getConnection;
  const previousSendVerificationEmail = emailService.sendVerificationEmail;
  const state = {
    committed: 0,
    rolledBack: 0,
    tokenUsed: false,
    emailExists: false,
    dormSlug: null,
    tokenHash: null,
    verificationEmail: null,
    subscriptionDates: null,
    managerLogin: null
  };
  const now = new Date("2026-12-28T00:00:00.000Z");

  db.execute = async (sql) => {
    assert.match(sql, /FROM plans/);
    return [[{
      id: 1,
      code: "free_trial",
      name: "Free trial",
      max_students: 20,
      max_technicians: 2,
      trial_days: 14,
      can_use_branding: 1,
      can_custom_primary_color: 0,
      can_use_cost_reports: 1,
      can_export_csv: 0,
      can_hide_powered_by: 0,
      months: 1,
      price_usd: "0.00"
    }], []];
  };
  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() { state.committed += 1; },
    async rollback() { state.rolledBack += 1; },
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("MAX(CASE WHEN plans.trial_days")) {
        return [state.emailExists ? [{ id: 10, used_trial: 1 }] : [], []];
      }
      if (
        sql.includes("FROM plans")
        && (sql.includes("code = 'free_trial'") || sql.includes("WHERE plans.code = ?"))
      ) {
        return [[{ id: 1, code: "free_trial", trial_days: 14 }], []];
      }
      if (sql.includes("INSERT INTO dorms")) {
        state.dormSlug = parameters[1];
        return [{ insertId: 42 }, []];
      }
      if (sql.includes("SELECT id FROM users WHERE dorm_id")) {
        return [[{ id: 17 }], []];
      }
      if (sql.includes("INSERT INTO users")) {
        state.managerLogin = parameters[2];
        return [{ insertId: 17 }, []];
      }
      if (sql.includes("INSERT INTO subscriptions")) {
        return [{ insertId: 89 }, []];
      }
      if (sql.includes("INSERT INTO email_tokens")) {
        state.tokenHash = parameters[1];
        return [{ insertId: 90 }, []];
      }
      if (sql.includes("FROM email_tokens")) {
        if (state.tokenUsed || parameters[0] !== state.tokenHash) {
          return [[], []];
        }
        return [[{
          token_id: 90,
          user_id: 17,
          dorm_id: 42,
          dorm_slug: state.dormSlug,
          trial_days: 14,
          subscription_id: 89,
          subscription_state: "pending_payment"
        }], []];
      }
      if (sql.includes("FROM subscriptions") && sql.includes("plans.trial_days")) {
        return [[{ id: 89, trial_days: 14 }], []];
      }
      if (sql.includes("users.email_verified_at IS NULL")) {
        return [[], []];
      }
      if (sql.includes("SELECT UTC_TIMESTAMP() AS starts_at")) {
        return [[{ starts_at: now }], []];
      }
      if (sql.includes("UPDATE email_tokens SET used_at")) {
        state.tokenUsed = true;
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE subscriptions")) {
        state.subscriptionDates = parameters.slice(0, 2);
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 1 }, []];
    }
  });
  emailService.sendVerificationEmail = async (email) => {
    state.verificationEmail = email;
  };

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const plansResponse = await fetch(`${baseUrl}/plans`);
    assert.equal(plansResponse.status, 200);
    const plansBody = await plansResponse.json();
    assert.equal(plansBody.data[0].code, "free_trial");
    assert.deepEqual(plansBody.data[0].prices, [{ months: 1, priceUsd: 0 }]);

    const signupResponse = await fetch(`${baseUrl}/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        managerName: "Taylor Manager",
        loginName: "taylor.manager",
        email: "Taylor@example.com",
        password: "DormFixStrongPassword123",
        dormName: "Maple House",
        planCode: "free_trial"
      })
    });
    assert.equal(signupResponse.status, 202);
    assert.equal(state.committed, 1);
    assert.equal(state.rolledBack, 0);
    assert.equal(state.verificationEmail.to, "taylor@example.com");
    assert.equal(state.managerLogin, "taylor.manager");
    const signupBody = await signupResponse.json();
    assert.equal(signupBody.dormSlug, state.dormSlug);

    const verificationToken = new URL(state.verificationEmail.verificationUrl).searchParams.get("token");
    const verifyResponse = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: verificationToken })
    });
    assert.equal(verifyResponse.status, 200);
    assert.equal((await verifyResponse.json()).dormSlug, signupBody.dormSlug);
    assert.deepEqual(state.subscriptionDates, ["2026-12-28 00:00:00", "2027-01-11 00:00:00"]);

    const replayResponse = await fetch(`${baseUrl}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: verificationToken })
    });
    assert.equal(replayResponse.status, 400);
    assert.equal((await replayResponse.json()).error, "INVALID_VERIFICATION_TOKEN");

    state.emailExists = true;
    const duplicateResponse = await fetch(`${baseUrl}/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        managerName: "Taylor Manager",
        loginName: "taylor.manager",
        email: "taylor@example.com",
        password: "DormFixStrongPassword123",
        dormName: "Maple House",
        planCode: "free_trial"
      })
    });
    assert.equal(duplicateResponse.status, 409);
    assert.equal((await duplicateResponse.json()).error, "TRIAL_ALREADY_USED");

    const resendResponse = await fetch(`${baseUrl}/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-registered@example.com" })
    });
    assert.equal(resendResponse.status, 202);
    assert.equal(
      (await resendResponse.json()).message,
      "If an account has an unverified email, a new verification link has been sent."
    );

    const loginStatuses = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const loginResponse = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      loginStatuses.push(loginResponse.status);
    }
    assert.deepEqual(loginStatuses.slice(0, 10), Array(10).fill(400));
    assert.equal(loginStatuses[10], 429);
  } finally {
    db.execute = previousExecute;
    db.getConnection = previousGetConnection;
    emailService.sendVerificationEmail = previousSendVerificationEmail;
    server.close();
  }
});
