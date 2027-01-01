const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const platformRouter = require("../src/routes/platform");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

function reportQuery(sql) {
  if (sql.includes("FROM payments") && sql.includes("DATE_FORMAT(reviewed_at")) {
    return [[{ month: "2026-01", approved_count: 2, approved_usd: "45.50" }], []];
  }
  if (sql.includes("FROM payments") && sql.includes("SUM(amount)")) {
    return [[{ approved_count: 2, approved_usd: "45.50" }], []];
  }
  if (sql.includes("FROM payments") && sql.includes("DATE_FORMAT(created_at")) {
    return [[
      { month: "2026-01", status: "pending_review", count: 1 },
      { month: "2026-01", status: "rejected", count: 1 }
    ], []];
  }
  if (sql.includes("FROM dorms") && sql.includes("GROUP BY status")) {
    return [[{ status: "active", count: 1 }], []];
  }
  if (sql.includes("FROM subscriptions") && sql.includes("GROUP BY state")) {
    return [[{ state: "active", count: 1 }], []];
  }
  if (sql.includes("FROM dorms") && sql.includes("DATE_FORMAT(created_at")) {
    return [[{ month: "2026-01", count: 1 }], []];
  }
  if (sql.includes("FROM subscriptions") && sql.includes("DATE_FORMAT(created_at")) {
    return [[{ month: "2026-01", count: 2 }], []];
  }
  if (sql.includes("state = 'expired'")) {
    return [[{ month: "2026-01", count: 1 }], []];
  }
  if (sql.includes("state = 'cancelled'")) {
    return [[], []];
  }
  if (sql.includes("cancel_at_period_end = 1")) {
    return [[{ count: 1 }], []];
  }
  if (sql.includes("LEFT JOIN subscriptions current_subscription")) {
    return [[{
      id: 1,
      name: "=SUM(1,1)",
      slug: "maple-house",
      status: "active",
      subscription_state: "active",
      subscription_ends_at: "2026-12-31T00:00:00Z",
      cancel_at_period_end: 0,
      plan_name: "Pro",
      max_students: 200,
      max_technicians: 10,
      active_students: 24,
      active_technicians: 2
    }], []];
  }
  throw new Error(`Unexpected platform report query: ${sql}`);
}

async function withPlatformApi(run, execute = reportQuery) {
  const previousExecute = db.execute;
  db.execute = execute;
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
    await run(baseUrl);
  } finally {
    db.execute = previousExecute;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
}

test("platform reports return date-filtered revenue, subscription, and plan usage data", async () => {
  const queries = [];
  await withPlatformApi(async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/reports?from=2026-01-01&to=2026-01-31`
    );
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.from, "2026-01-01");
    assert.equal(data.to, "2026-01-31");
    assert.equal(data.revenuePayments.approvedRevenueUsd, 45.5);
    assert.equal(data.revenuePayments.approvedPaymentCount, 2);
    assert.equal(data.revenuePayments.pendingReviewCount, 1);
    assert.equal(data.dormSubscription.scheduledCancellationCount, 1);
    assert.equal(data.dormSubscription.expiriesMonthly[0].count, 1);
    assert.equal(data.planUsage[0].activeStudents, 24);
    assert.equal(data.planUsage[0].maxStudents, 200);
  }, async (sql, parameters = []) => {
    queries.push({ sql, parameters });
    return reportQuery(sql);
  });

  const rangedQueries = queries.filter(({ parameters }) => parameters.length > 0);
  assert.ok(rangedQueries.length > 0);
  assert.ok(rangedQueries.every(({ parameters }) => (
    parameters[0] === "2026-01-01" && parameters[1] === "2026-01-31"
  )));
  const planUsageQuery = queries.find(({ sql }) => sql.includes("LEFT JOIN subscriptions current_subscription"));
  assert.match(
    planUsageQuery.sql,
    /DATE_ADD\(subscription\.ends_at, INTERVAL 7 DAY\) > UTC_TIMESTAMP\(\)/
  );
});

test("platform reports reject invalid dates and reversed ranges", async () => {
  let databaseCalls = 0;
  await withPlatformApi(async (baseUrl) => {
    const invalidDate = await fetch(`${baseUrl}/reports?from=2026-02-30&to=2026-03-01`);
    assert.equal(invalidDate.status, 400);
    assert.equal((await invalidDate.json()).error, "VALIDATION_ERROR");

    const reversedRange = await fetch(`${baseUrl}/reports?from=2026-03-01&to=2026-02-01`);
    assert.equal(reversedRange.status, 400);
    assert.equal((await reversedRange.json()).error, "VALIDATION_ERROR");
  }, async () => {
    databaseCalls += 1;
    throw new Error("Invalid report ranges must not query the database.");
  });
  assert.equal(databaseCalls, 0);
});

test("platform usage CSV exports safely quote user-provided dorm names", async () => {
  await withPlatformApi(async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/reports/export.csv?report=plan_usage&from=2026-01-01&to=2026-01-31`
    );
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/csv/);
    assert.match(
      response.headers.get("content-disposition"),
      /dormfix-plan_usage-2026-01-01-to-2026-01-31\.csv/
    );
    const csv = await response.text();
    assert.match(csv, /"'=SUM\(1,1\)"/);
    assert.match(csv, /"active_students","max_students"/);
  });
});
