const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const platformRouter = require("../src/routes/platform");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("platform dashboard and dorm status routes expose aggregates and update a dorm", async () => {
  const previousExecute = db.execute;
  const queries = [];
  db.execute = async (sql, parameters = []) => {
    queries.push({ sql, parameters });
    if (sql.includes("SELECT status, COUNT(*) AS count FROM dorms")) {
      return [[
        { status: "active", count: 3 },
        { status: "suspended", count: 1 }
      ], []];
    }
    if (sql.includes("SELECT COUNT(*) AS count FROM dorms WHERE archived_at IS NOT NULL")) {
      return [[{ count: 2 }], []];
    }
    if (sql.includes("FROM payments WHERE status = 'pending_review'")) {
      return [[{ count: 2 }], []];
    }
    if (sql.includes("FROM subscriptions") && sql.includes("GROUP BY state")) {
      return [[
        { state: "active", count: 2 },
        { state: "trial", count: 1 }
      ], []];
    }
    if (sql.includes("COALESCE(SUM(amount)")) {
      return [[{ monthly_income: "190.00" }], []];
    }
    if (sql.includes("FROM dorms") && sql.includes("LEFT JOIN users")) {
      const isArchived = sql.includes("dorms.archived_at IS NOT NULL");
      return [[{
        id: 2,
        name: "Maple House",
        slug: "maple-house",
        status: "active",
        archived_at: isArchived ? "2026-12-30T00:00:00Z" : null,
        created_at: "2026-12-29T00:00:00Z",
        manager_name: "Taylor Manager",
        manager_email: "taylor@example.com",
        plan_code: "pro",
        plan_name: "Pro",
        subscription_state: "active",
        subscription_ends_at: "2027-12-29T00:00:00Z",
        active_students: 34,
        active_technicians: 4
      }], []];
    }
    if (sql.includes("UPDATE dorms SET status")) {
      return [{ affectedRows: parameters[0] === "suspended" ? 1 : 0 }, []];
    }
    if (sql.includes("SELECT id, archived_at FROM dorms")) {
      return [[], []];
    }
    throw new Error(`Unexpected platform test query: ${sql}`);
  };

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
    const dashboardResponse = await fetch(`${baseUrl}/dashboard`);
    assert.equal(dashboardResponse.status, 200);
    const dashboard = await dashboardResponse.json();
    assert.equal(dashboard.data.dorms.total, 4);
    assert.equal(dashboard.data.dorms.archived, 2);
    assert.equal(dashboard.data.paymentsPendingReview, 2);
    assert.equal(dashboard.data.monthlyApprovedIncomeUsd, 190);

    const dormsResponse = await fetch(`${baseUrl}/dorms?status=active`);
    assert.equal(dormsResponse.status, 200);
    const dorms = await dormsResponse.json();
    assert.equal(dorms.data[0].slug, "maple-house");
    assert.equal(dorms.data[0].activeStudents, 34);
    assert.equal(dorms.data[0].archivedAt, null);

    const archivedResponse = await fetch(`${baseUrl}/dorms?status=archived`);
    assert.equal(archivedResponse.status, 200);
    const archivedDorms = await archivedResponse.json();
    assert.equal(archivedDorms.data[0].archivedAt, "2026-12-30T00:00:00Z");
    assert.ok(queries.some(({ sql }) => sql.includes("dorms.archived_at IS NULL")));
    assert.ok(queries.some(({ sql }) => sql.includes("dorms.archived_at IS NOT NULL")));

    const suspendResponse = await fetch(`${baseUrl}/dorms/2/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "suspended" })
    });
    assert.equal(suspendResponse.status, 200);
    assert.equal((await suspendResponse.json()).status, "suspended");
  } finally {
    db.execute = previousExecute;
    server.close();
  }
});
