const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const { once } = require("node:events");
const { test } = require("node:test");
const app = require("../src/app");
const config = require("../src/config/env");
const db = require("../src/config/db");

test("platform admin can activate or suspend a dorm subscription", async () => {
  const previousExecute = db.execute;
  const previousGetConnection = db.getConnection;
  const previousSecret = config.jwtSecret;
  const passwordHash = await bcrypt.hash("PlatformAdmin123!", 4);
  const admin = { id: 9, name: "Super Admin", email: "owner@example.com", password_hash: passwordHash, is_active: 1 };
  const state = { status: "active", subscriptionId: 44 };

  config.jwtSecret = "platform-subscription-control-test-secret";
  db.execute = async (sql, parameters = []) => {
    if (sql.includes("FROM platform_admins") && sql.includes("WHERE email = ?")) {
      return [[admin], []];
    }
    if (sql.includes("FROM platform_admins") && sql.includes("WHERE id = ?")) {
      return [[{ id: admin.id, name: admin.name, email: admin.email }], []];
    }
    throw new Error(`Unexpected platform subscription query: ${sql}`);
  };

  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("SELECT id, name, archived_at FROM dorms")) {
        return [[{ id: 12, name: "Test Dorm", archived_at: null }], []];
      }
      if (sql.includes("FROM subscriptions") && sql.includes("ORDER BY id DESC")) {
        return [[{ id: state.subscriptionId, months: 12, state: "pending_payment" }], []];
      }
      if (sql.includes("UPDATE subscriptions")) {
        state.status = sql.includes("state = 'active'") ? "active" : "suspended";
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE dorms SET status")) {
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`Unexpected subscription transaction query: ${sql}`);
    }
  });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const loginResponse = await fetch(`${baseUrl}/auth/platform-login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: admin.email, password: "PlatformAdmin123!" })
    });
    assert.equal(loginResponse.status, 200);
    const login = await loginResponse.json();
    const headers = {
      Authorization: `Bearer ${login.token}`,
      "Content-Type": "application/json"
    };

    const activateResponse = await fetch(`${baseUrl}/platform/dorms/12/subscription`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "active" })
    });
    assert.equal(activateResponse.status, 200);
    assert.equal((await activateResponse.json()).status, "active");
    assert.equal(state.status, "active");

    const suspendResponse = await fetch(`${baseUrl}/platform/dorms/12/subscription`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "suspended" })
    });
    assert.equal(suspendResponse.status, 200);
    assert.equal((await suspendResponse.json()).status, "suspended");
    assert.equal(state.status, "suspended");
  } finally {
    db.execute = previousExecute;
    db.getConnection = previousGetConnection;
    config.jwtSecret = previousSecret;
    server.close();
  }
});
