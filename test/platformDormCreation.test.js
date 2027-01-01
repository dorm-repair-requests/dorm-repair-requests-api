const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const platformRouter = require("../src/routes/platform");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("platform admin can create a dorm with a chosen manager login and initial password", async () => {
  const previousGetConnection = db.getConnection;
  const state = {
    duplicateEmail: false,
    committed: 0,
    rolledBack: 0,
    managerParameters: null,
    managerSql: null,
    subscriptionParameters: null,
    subscriptionSql: null
  };
  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() { state.committed += 1; },
    async rollback() { state.rolledBack += 1; },
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("SELECT id FROM users WHERE email")) {
        return [state.duplicateEmail ? [{ id: 8 }] : [], []];
      }
      if (sql.includes("FROM plans") && sql.includes("trial_days = 0")) {
        return [[{ id: 3, code: "pro", name: "Pro" }], []];
      }
      if (sql.includes("INSERT INTO dorms")) {
        return [{ insertId: 42 }, []];
      }
      if (sql.includes("INSERT INTO users")) {
        state.managerSql = sql;
        state.managerParameters = parameters;
        return [{ insertId: 17 }, []];
      }
      if (sql.includes("INSERT INTO system_settings")) {
        return [{ insertId: 1 }, []];
      }
      if (sql.includes("INSERT INTO problem_categories")) {
        return [{ affectedRows: 4 }, []];
      }
      if (sql.includes("SELECT UTC_TIMESTAMP() AS starts_at")) {
        return [[{ starts_at: new Date("2026-12-31T00:00:00.000Z") }], []];
      }
      if (sql.includes("INSERT INTO subscriptions")) {
        state.subscriptionSql = sql;
        state.subscriptionParameters = parameters;
        return [{ insertId: 89 }, []];
      }
      throw new Error(`Unexpected dorm creation query: ${sql}`);
    }
  });

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: 1, role: req.get("x-test-role") || "platform_admin" };
    next();
  });
  app.use("/platform", platformRouter);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/platform/dorms`;
  const initialPassword = "NewManagerPassword123!";

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dormName: "Maple House",
        managerName: "Taylor Manager",
        managerLogin: "taylor.manager",
        managerEmail: "Taylor@example.com",
        managerPassword: initialPassword,
        planCode: "pro",
        months: 12
      })
    });
    assert.equal(response.status, 201);
    const body = await response.json();
    assert.equal(body.data.dormName, "Maple House");
    assert.equal(body.data.managerLogin, "taylor.manager");
    assert.equal(body.data.planCode, "pro");
    assert.equal(body.data.months, 12);
    assert.equal(body.data.temporaryPassword, undefined);
    assert.match(state.managerSql, /email_verified_at/);
    assert.match(state.managerSql, /must_change_password/);
    assert.equal(await bcrypt.compare(initialPassword, state.managerParameters[4]), true);
    assert.equal(state.managerParameters[2], "taylor.manager");
    assert.match(state.subscriptionSql, /'active'/);
    assert.equal(state.subscriptionParameters[2], 12);
    assert.equal(state.subscriptionParameters[3], "2026-12-31 00:00:00");
    assert.equal(state.subscriptionParameters[4], "2027-12-31 00:00:00");
    assert.equal(state.committed, 1);

    state.duplicateEmail = true;
    const duplicateResponse = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dormName: "Another House",
        managerName: "Taylor Manager",
        managerLogin: "taylor.manager",
        managerEmail: "taylor@example.com",
        managerPassword: initialPassword,
        planCode: "pro",
        months: 12
      })
    });
    assert.equal(duplicateResponse.status, 409);
    assert.equal((await duplicateResponse.json()).error, "EMAIL_ALREADY_REGISTERED");
    assert.equal(state.rolledBack, 1);

    const forbiddenResponse = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-role": "manager"
      },
      body: JSON.stringify({
        dormName: "Blocked House",
        managerName: "Taylor Manager",
        managerLogin: "taylor.manager",
        managerEmail: "other@example.com",
        managerPassword: initialPassword,
        planCode: "pro",
        months: 12
      })
    });
    assert.equal(forbiddenResponse.status, 403);
  } finally {
    db.getConnection = previousGetConnection;
    server.close();
  }
});
