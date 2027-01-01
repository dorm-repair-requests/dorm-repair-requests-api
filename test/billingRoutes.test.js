const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { test } = require("node:test");
const app = require("../src/app");
const config = require("../src/config/env");
const db = require("../src/config/db");
const emailService = require("../src/services/email");

test("KHQR checkout uses server pricing, receipts stay private, and platform approval activates paid plans", async () => {
  const originalExecute = db.execute;
  const originalGetConnection = db.getConnection;
  const originalSecret = config.jwtSecret;
  const originalKhqrPath = config.khqrImagePath;
  const originalKhqrPaymentUrl = config.khqrPaymentUrl;
  const originalKhqrConfig = {
    accountType: config.khqrAccountType,
    bakongAccountId: config.khqrBakongAccountId,
    merchantName: config.khqrMerchantName,
    merchantCity: config.khqrMerchantCity,
    merchantId: config.khqrMerchantId,
    acquiringBank: config.khqrAcquiringBank
  };
  const originalUploadDir = config.uploadDir;
  const originalReceivedEmail = emailService.sendPaymentReceivedEmail;
  const originalDecisionEmail = emailService.sendPaymentDecisionEmail;
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "dormfix-payments-"));
  const khqrPath = path.join(root, "khqr.png");
  const uploadDir = path.join(root, "uploads");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8ioAAAAASUVORK5CYII=",
    "base64"
  );
  await fs.writeFile(khqrPath, png);

  const adminPasswordHash = bcrypt.hashSync("PlatformSecret123!", 4);
  const trialEndsAt = new Date(Date.now() + 2 * 86400000);
  const distantPaidPeriodEnd = new Date(Date.now() + 31 * 86400000);
  const state = {
    committed: 0,
    rolledBack: 0,
    emailEvents: [],
    receiptFile: null,
    paymentStatus: "awaiting_receipt",
    subscriptionState: "pending_payment",
    approvedDates: null,
    readOnly: false,
    currentSubscriptionState: "trial",
    currentSubscriptionEndsAt: trialEndsAt
  };
  config.jwtSecret = "billing-routes-test-secret";
  config.khqrImagePath = khqrPath;
  config.khqrPaymentUrl = "https://pay.ababank.com/oRF8/huko534t";
  config.khqrAccountType = "individual";
  config.khqrBakongAccountId = "dormfix@abaa";
  config.khqrMerchantName = "DormFix";
  config.khqrMerchantCity = "Phnom Penh";
  config.khqrMerchantId = "";
  config.khqrAcquiringBank = "";
  config.uploadDir = uploadDir;
  emailService.sendPaymentReceivedEmail = async (details) => state.emailEvents.push({
    type: "received",
    ...details
  });
  emailService.sendPaymentDecisionEmail = async (details) => state.emailEvents.push({
    type: "decision",
    ...details
  });

  db.execute = async (sql, parameters = []) => {
    if (sql.includes("FROM platform_admins") && sql.includes("password_hash")) {
      return [[{
        id: 99,
        name: "Platform Owner",
        email: "owner@example.com",
        password_hash: adminPasswordHash
      }], []];
    }
    if (sql.includes("FROM platform_admins") && sql.includes("WHERE id = ?")) {
      return parameters[0] === 99
        ? [[{ id: 99, name: "Platform Owner", email: "owner@example.com" }], []]
        : [[], []];
    }
    if (sql.includes("SELECT users.name, users.role, users.dorm_id")) {
      const id = Number(parameters[0]);
      return [[{
        name: id === 18 ? "Other Dorm Manager" : "Maple House Manager",
        role: "manager",
        dorm_id: id === 18 ? 8 : 42,
        is_active: 1,
        must_change_password: 0,
        dorm_slug: id === 18 ? "other-dorm" : "maple-house"
      }], []];
    }
    if (sql.includes("subscription_count") && sql.includes("FROM subscriptions")) {
      return [[{
        subscription_count: 1,
        has_current: state.readOnly ? 0 : 1,
        within_grace: 0
      }], []];
    }
    if (sql.includes("subscriptions.id, subscriptions.months")) {
      return [[], []];
    }
    if (sql.includes("SELECT amount, status") && sql.includes("FROM payments")) {
      return Number(parameters[0]) === 201 && Number(parameters[1]) === 42
        ? [[{ amount: "90.00", status: state.paymentStatus }], []]
        : [[], []];
    }
    if (sql.includes("WHERE payments.dorm_id = ?")) {
      return [[], []];
    }
    if (sql.includes("FROM plans") && sql.includes("plan_prices")) {
      return [[], []];
    }
    if (sql.includes("SELECT receipt_file, receipt_mime_type")) {
      const isManagerRequest = sql.includes("AND dorm_id = ?");
      if (
        Number(parameters[0]) === 201
        && state.receiptFile
        && (!isManagerRequest || Number(parameters[1]) === 42)
      ) {
        return [[{
          receipt_file: state.receiptFile,
          receipt_mime_type: "image/png"
        }], []];
      }
      return [[], []];
    }
    if (sql.includes("FROM payments") && sql.includes("WHERE payments.status = ?")) {
      return [[], []];
    }
    throw new Error(`Unexpected billing test query: ${sql}`);
  };

  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() { state.committed += 1; },
    async rollback() { state.rolledBack += 1; },
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("SELECT id FROM dorms WHERE id = ?")) {
        return [[{ id: 42 }], []];
      }
      if (sql.includes("FROM payments") && sql.includes("status IN ('awaiting_receipt'")) {
        return [[], []];
      }
      if (sql.includes("SELECT subscriptions.id, subscriptions.plan_id")) {
        if (state.currentSubscriptionEndsAt.getTime() <= Date.now()) {
          return [[], []];
        }
        return [[{
          id: 88,
          plan_id: 1,
          price_paid: "0.00",
          starts_at: new Date("2026-12-28T00:00:00.000Z"),
          ends_at: state.currentSubscriptionEndsAt,
          state: state.currentSubscriptionState,
          max_students: 20,
          max_technicians: 2,
          can_use_branding: 1,
          can_custom_primary_color: 0,
          can_use_cost_reports: 1,
          can_export_csv: 0,
          can_hide_powered_by: 0
        }], []];
      }
      if (sql.includes("SELECT id, plan_id, state, ends_at")) {
        return state.currentSubscriptionState === "past_due"
          ? [[{
            id: 88,
            plan_id: 2,
            state: "past_due",
            ends_at: state.currentSubscriptionEndsAt
          }], []]
          : [[], []];
      }
      if (sql.includes("FROM plans") && sql.includes("plan_prices.months = ?")) {
        return [[{
          id: 2,
          code: "starter",
          name: "Starter",
          trial_days: 0,
          max_students: 50,
          max_technicians: 3,
          can_use_branding: 1,
          can_custom_primary_color: 0,
          can_use_cost_reports: 0,
          can_export_csv: 0,
          can_hide_powered_by: 0,
          price_usd: "90.00"
        }], []];
      }
      if (sql.includes("INSERT INTO subscriptions")) {
        return [{ insertId: 101 }, []];
      }
      if (sql.includes("INSERT INTO payments")) {
        return [{ insertId: 201 }, []];
      }
      if (sql.includes("SELECT payments.id, payments.amount")) {
        return [[{
          id: 201,
          amount: "90.00",
          status: state.paymentStatus,
          plan_name: "Starter",
          manager_name: "Maple House Manager",
          email: "manager@example.com",
          email_verified_at: new Date()
        }], []];
      }
      if (sql.includes("UPDATE payments") && sql.includes("status = 'awaiting_receipt'")) {
        state.receiptFile = parameters[0];
        state.paymentStatus = "pending_review";
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("SELECT payments.*")) {
        return [[{
          id: 201,
          dorm_id: 42,
          subscription_id: 101,
          previous_subscription_id: 88,
          plan_id: 2,
          intent: "upgrade",
          months: 12,
          amount: "90.00",
          receipt_file: state.receiptFile,
          status: state.paymentStatus,
          plan_name: "Starter",
          dorm_name: "Maple House",
          dorm_slug: "maple-house",
          manager_name: "Maple House Manager",
          email: "manager@example.com",
          email_verified_at: new Date()
        }], []];
      }
      if (sql.includes("SELECT id, state, starts_at, ends_at")) {
        return [[{ id: 101, state: state.subscriptionState }], []];
      }
      if (sql.includes("SELECT state, ends_at FROM subscriptions")) {
        return [[{
          state: "trial",
          ends_at: trialEndsAt
        }], []];
      }
      if (sql.includes("UPDATE subscriptions") && sql.includes("SET state = 'cancelled'")) {
        state.subscriptionState = "cancelled";
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE subscriptions") && sql.includes("SET state = 'active'")) {
        state.subscriptionState = "active";
        state.approvedDates = parameters.slice(0, 3);
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE payments") && sql.includes("reviewed_by")) {
        state.paymentStatus = parameters[0];
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`Unexpected billing transaction query: ${sql}`);
    }
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  const managerToken = jwt.sign(
    { sub: "17", role: "manager" },
    config.jwtSecret,
    { expiresIn: "1h", algorithm: "HS256" }
  );

  try {
    const loginResponse = await fetch(`${baseUrl}/auth/platform-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "OWNER@example.com", password: "PlatformSecret123!" })
    });
    assert.equal(loginResponse.status, 200);
    const platformToken = (await loginResponse.json()).token;

    const billingSummaryResponse = await fetch(`${baseUrl}/billing`, {
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    assert.equal(billingSummaryResponse.status, 200);
    assert.equal(
      (await billingSummaryResponse.json()).paymentUrl,
      config.khqrPaymentUrl
    );

    state.currentSubscriptionState = "active";
    state.currentSubscriptionEndsAt = distantPaidPeriodEnd;
    const earlyRenewalResponse = await fetch(`${baseUrl}/billing/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${managerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ planCode: "starter", months: 12, intent: "renewal" })
    });
    assert.equal(earlyRenewalResponse.status, 409);
    assert.equal((await earlyRenewalResponse.json()).error, "RENEWAL_NOT_AVAILABLE");

    state.currentSubscriptionState = "past_due";
    state.currentSubscriptionEndsAt = new Date(Date.now() - 8 * 86400000);
    const expiredGraceResponse = await fetch(`${baseUrl}/billing/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${managerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ planCode: "starter", months: 12, intent: "renewal" })
    });
    assert.equal(expiredGraceResponse.status, 409);
    assert.equal((await expiredGraceResponse.json()).error, "RENEWAL_NOT_AVAILABLE");

    state.currentSubscriptionEndsAt = new Date(Date.now() - 86400000);
    const graceRenewalResponse = await fetch(`${baseUrl}/billing/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${managerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ planCode: "starter", months: 12, intent: "renewal" })
    });
    assert.equal(graceRenewalResponse.status, 201);

    state.currentSubscriptionState = "trial";
    state.currentSubscriptionEndsAt = trialEndsAt;

    const paymentInstructions = await fetch(`${baseUrl}/billing/khqr`, {
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    assert.equal(paymentInstructions.status, 200);
    assert.equal(paymentInstructions.headers.get("content-type"), "image/png");
    assert.equal((await paymentInstructions.arrayBuffer()).byteLength, png.length);

    const dynamicPaymentQr = await fetch(`${baseUrl}/billing/payments/201/khqr`, {
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    assert.equal(dynamicPaymentQr.status, 200);
    assert.equal(dynamicPaymentQr.headers.get("content-type"), "image/png");
    assert.equal(dynamicPaymentQr.headers.get("x-khqr-mode"), "dynamic");
    assert.ok(Number(dynamicPaymentQr.headers.get("x-khqr-expires-at")) > Date.now());
    assert.ok((await dynamicPaymentQr.arrayBuffer()).byteLength > 1000);

    const configuredImagePath = config.khqrImagePath;
    config.khqrImagePath = "";
    const checkoutResponse = await fetch(`${baseUrl}/billing/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${managerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        planCode: "starter",
        months: 12,
        intent: "upgrade",
        amountUsd: 0.01
      })
    });
    config.khqrImagePath = configuredImagePath;
    assert.equal(checkoutResponse.status, 201);
    const checkout = await checkoutResponse.json();
    assert.equal(checkout.paymentId, 201);
    assert.equal(checkout.amountUsd, "90.00");
    assert.equal(checkout.creditUsd, "0.00");

    const invalidReceiptForm = new FormData();
    invalidReceiptForm.append(
      "receipt",
      new Blob([Buffer.from("not-an-image")], { type: "image/png" }),
      "receipt.png"
    );
    const invalidReceiptResponse = await fetch(`${baseUrl}/billing/payments/201/receipt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${managerToken}` },
      body: invalidReceiptForm
    });
    assert.equal(invalidReceiptResponse.status, 400);
    assert.equal((await invalidReceiptResponse.json()).error, "VALIDATION_ERROR");

    const oversizedReceiptForm = new FormData();
    oversizedReceiptForm.append(
      "receipt",
      new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: "image/png" }),
      "large-receipt.png"
    );
    const oversizedReceiptResponse = await fetch(`${baseUrl}/billing/payments/201/receipt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${managerToken}` },
      body: oversizedReceiptForm
    });
    assert.equal(oversizedReceiptResponse.status, 400);
    assert.equal((await oversizedReceiptResponse.json()).error, "VALIDATION_ERROR");

    const receiptForm = new FormData();
    receiptForm.append("receipt", new Blob([png], { type: "image/png" }), "receipt.png");
    const receiptResponse = await fetch(`${baseUrl}/billing/payments/201/receipt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${managerToken}` },
      body: receiptForm
    });
    assert.equal(receiptResponse.status, 202);
    assert.equal((await receiptResponse.json()).status, "pending_review");
    assert.equal(state.emailEvents[0].type, "received");
    assert.equal(await fs.readFile(path.join(uploadDir, "payment-receipts", state.receiptFile)).then((file) => file.length), png.length);

    const listResponse = await fetch(`${baseUrl}/platform/payments`, {
      headers: { Authorization: `Bearer ${platformToken}` }
    });
    assert.equal(listResponse.status, 200);
    assert.deepEqual((await listResponse.json()).data, []);

    const reviewResponse = await fetch(`${baseUrl}/platform/payments/201`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${platformToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status: "approved" })
    });
    assert.equal(reviewResponse.status, 200);
    assert.equal(state.paymentStatus, "approved");
    assert.equal(state.subscriptionState, "active");
    assert.equal(state.approvedDates[0], "90.00");
    assert.equal(
      state.approvedDates[1],
      trialEndsAt.toISOString().slice(0, 19).replace("T", " ")
    );
    assert.match(state.approvedDates[2], /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    assert.equal(state.emailEvents[1].type, "decision");
    assert.equal(state.emailEvents[1].approved, true);

    const duplicateReviewResponse = await fetch(`${baseUrl}/platform/payments/201`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${platformToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status: "approved" })
    });
    assert.equal(duplicateReviewResponse.status, 409);
    assert.equal((await duplicateReviewResponse.json()).error, "PAYMENT_ALREADY_REVIEWED");

    const managerReceipt = await fetch(`${baseUrl}/billing/payments/201/receipt`, {
      headers: { Authorization: `Bearer ${managerToken}` }
    });
    assert.equal(managerReceipt.status, 200);
    assert.equal(managerReceipt.headers.get("content-type"), "image/png");

    const otherDormToken = jwt.sign(
      { sub: "18", role: "manager" },
      config.jwtSecret,
      { expiresIn: "1h", algorithm: "HS256" }
    );
    const crossDormReceipt = await fetch(`${baseUrl}/billing/payments/201/receipt`, {
      headers: { Authorization: `Bearer ${otherDormToken}` }
    });
    assert.equal(crossDormReceipt.status, 404);

    state.readOnly = true;
    const managerCannotReview = await fetch(`${baseUrl}/platform/payments/201`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${managerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status: "approved" })
    });
    assert.equal(managerCannotReview.status, 403);
    assert.equal((await managerCannotReview.json()).error, "FORBIDDEN");

    state.paymentStatus = "awaiting_receipt";
    state.subscriptionState = "pending_payment";
    state.receiptFile = null;
    const rejectionCheckout = await fetch(`${baseUrl}/billing/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${managerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        planCode: "starter",
        months: 12,
        intent: "upgrade"
      })
    });
    assert.equal(rejectionCheckout.status, 201);

    const rejectionReceiptForm = new FormData();
    rejectionReceiptForm.append("receipt", new Blob([png], { type: "image/png" }), "receipt.png");
    const rejectionReceipt = await fetch(`${baseUrl}/billing/payments/201/receipt`, {
      method: "POST",
      headers: { Authorization: `Bearer ${managerToken}` },
      body: rejectionReceiptForm
    });
    assert.equal(rejectionReceipt.status, 202);

    const rejectionResponse = await fetch(`${baseUrl}/platform/payments/201`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${platformToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        status: "rejected",
        rejectReason: "The transfer amount does not match."
      })
    });
    assert.equal(rejectionResponse.status, 200);
    assert.equal(state.paymentStatus, "rejected");
    assert.equal(state.subscriptionState, "cancelled");
    assert.equal(state.emailEvents[3].approved, false);
    assert.equal(state.emailEvents[3].rejectReason, "The transfer amount does not match.");
    assert.equal(state.committed, 7);
    assert.equal(state.rolledBack, 3);
  } finally {
    db.execute = originalExecute;
    db.getConnection = originalGetConnection;
    config.jwtSecret = originalSecret;
    config.khqrImagePath = originalKhqrPath;
    config.khqrPaymentUrl = originalKhqrPaymentUrl;
    config.khqrAccountType = originalKhqrConfig.accountType;
    config.khqrBakongAccountId = originalKhqrConfig.bakongAccountId;
    config.khqrMerchantName = originalKhqrConfig.merchantName;
    config.khqrMerchantCity = originalKhqrConfig.merchantCity;
    config.khqrMerchantId = originalKhqrConfig.merchantId;
    config.khqrAcquiringBank = originalKhqrConfig.acquiringBank;
    config.uploadDir = originalUploadDir;
    emailService.sendPaymentReceivedEmail = originalReceivedEmail;
    emailService.sendPaymentDecisionEmail = originalDecisionEmail;
    server.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});
