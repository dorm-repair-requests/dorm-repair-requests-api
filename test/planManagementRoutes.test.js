const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const platformRouter = require("../src/routes/platform");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("platform plan management updates limits and future prices", async () => {
  const previousExecute = db.execute;
  const previousGetConnection = db.getConnection;
  const state = { updated: null, prices: [] };

  db.execute = async (sql) => {
    if (sql.includes("FROM plans") && sql.includes("plan_prices.id AS price_id")) {
      return [[
        {
          id: 2,
          code: "starter",
          name: "Starter",
          max_students: 50,
          max_technicians: 3,
          trial_days: 0,
          can_use_branding: 1,
          can_custom_primary_color: 0,
          can_use_cost_reports: 0,
          can_export_csv: 0,
          can_hide_powered_by: 0,
          active: 1,
          price_id: 5,
          months: 12,
          price_usd: "90.00",
          price_active: 1
        }
      ], []];
    }
    throw new Error(`Unexpected plan management query: ${sql}`);
  };
  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("SELECT id, code, trial_days FROM plans")) {
        return [[{ id: 2, code: "starter", trial_days: 0 }], []];
      }
      if (sql.includes("UPDATE plans")) {
        state.updated = parameters;
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("INSERT INTO plan_prices")) {
        state.prices.push(parameters);
        return [{ affectedRows: 1 }, []];
      }
      return [{ affectedRows: 1 }, []];
    }
  });

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: 1, role: "platform_admin" };
    next();
  });
  app.use("/platform", platformRouter);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/platform`;

  try {
    const listResponse = await fetch(`${baseUrl}/plans`);
    assert.equal(listResponse.status, 200);
    const listBody = await listResponse.json();
    assert.equal(listBody.data[0].code, "starter");
    assert.equal(listBody.data[0].prices[0].priceUsd, 90);

    const updateResponse = await fetch(`${baseUrl}/plans/2`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Starter Plus",
        maxStudents: 60,
        maxTechnicians: 4,
        trialDays: 0,
        active: true,
        features: {
          branding: true,
          customPrimaryColor: false,
          costReports: true,
          exportCsv: false,
          hidePoweredBy: false
        },
        prices: [
          { months: 1, priceUsd: 10, active: true },
          { months: 12, priceUsd: 100, active: true },
          { months: 24, priceUsd: 180, active: true }
        ]
      })
    });
    assert.equal(updateResponse.status, 200);
    const updateBody = await updateResponse.json();
    assert.equal(updateBody.data.name, "Starter Plus");
    assert.equal(updateBody.data.maxStudents, 60);
    assert.equal(state.prices.length, 3);
  } finally {
    db.execute = previousExecute;
    db.getConnection = previousGetConnection;
    server.close();
  }
});
