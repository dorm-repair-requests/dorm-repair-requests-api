const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const jwt = require("jsonwebtoken");
const { once } = require("node:events");
const { test } = require("node:test");
const app = require("../src/app");
const db = require("../src/config/db");
const config = require("../src/config/env");
const emailService = require("../src/services/email");

test("paid public signup creates a login and scopes receipt upload to its payment token", async () => {
  const previousGetConnection = db.getConnection;
  const previousSendVerificationEmail = emailService.sendVerificationEmail;
  const state = {
    committed: 0,
    receiptFileName: null,
    paymentStatus: "awaiting_receipt"
  };
  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() { state.committed += 1; },
    async rollback() {},
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("MAX(CASE WHEN plans.trial_days")) {
        return [[], []];
      }
      if (sql.includes("WHERE plans.code = ?") && sql.includes("plan_prices")) {
        return [[{ id: 3, code: "pro", trial_days: 0, price_usd: "190.00" }], []];
      }
      if (sql.includes("INSERT INTO dorms")) {
        return [{ insertId: 42 }, []];
      }
      if (sql.includes("INSERT INTO users")) {
        state.login = parameters[2];
        return [{ insertId: 17 }, []];
      }
      if (sql.includes("SELECT id FROM users WHERE dorm_id")) {
        return [[{ id: 17 }], []];
      }
      if (sql.includes("INSERT INTO subscriptions")) {
        return [{ insertId: 89 }, []];
      }
      if (sql.includes("INSERT INTO payments")) {
        return [{ insertId: 90 }, []];
      }
      if (sql.includes("INSERT INTO email_tokens")) {
        return [{ insertId: 91 }, []];
      }
      if (sql.includes("SELECT payments.id, payments.amount")) {
        return [[{
          id: 90,
          amount: "190.00",
          status: state.paymentStatus,
          months: 12,
          plan_name: "Pro",
          dorm_name: "Maple House",
          manager_name: "Taylor Manager",
          email: "taylor@example.com",
          email_verified_at: null
        }], []];
      }
      if (sql.includes("UPDATE payments") && sql.includes("receipt_file")) {
        state.receiptFileName = parameters[0];
        state.paymentStatus = "pending_review";
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 1 }, []];
    }
  });
  emailService.sendVerificationEmail = async () => {};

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
    assert.equal(signupBody.amountUsd, 190);
    assert.equal(state.login, "taylor.manager");
    const token = signupBody.paymentUploadToken;
    const claims = jwt.decode(token);
    assert.equal(claims.purpose, "signup_payment");
    assert.equal(claims.sub, "90");

    const unauthorized = await fetch(`${baseUrl}/signup/payments/90/receipt`, {
      method: "POST"
    });
    assert.equal(unauthorized.status, 401);
    const wrongPayment = await fetch(`${baseUrl}/signup/payments/91/receipt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(wrongPayment.status, 401);

    const formData = new FormData();
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkV8AAAAASUVORK5CYII=",
      "base64"
    );
    formData.append("receipt", new Blob([png], { type: "image/png" }), "receipt.png");
    const receiptResponse = await fetch(`${baseUrl}/signup/payments/90/receipt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    assert.equal(receiptResponse.status, 202);
    assert.equal((await receiptResponse.json()).status, "pending_review");
    assert.equal(state.paymentStatus, "pending_review");
    assert.equal(state.committed, 2);
  } finally {
    if (state.receiptFileName) {
      await fs.unlink(path.join(config.uploadDir, "payment-receipts", state.receiptFileName))
        .catch((error) => {
          if (error.code !== "ENOENT") {
            throw error;
          }
        });
    }
    db.getConnection = previousGetConnection;
    emailService.sendVerificationEmail = previousSendVerificationEmail;
    server.close();
  }
});
