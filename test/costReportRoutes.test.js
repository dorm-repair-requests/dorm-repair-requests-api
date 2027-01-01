const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const reportRoutes = require("../src/routes/reports");
const requestRoutes = require("../src/routes/requests");
const errorHandler = require("../src/middleware/errorHandler");

async function withApi(testCallback) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = {
      id: 8,
      dormId: 1,
      role: req.header("x-test-role") || "technician"
    };
    next();
  });
  app.use("/requests", requestRoutes);
  app.use("/reports", reportRoutes);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    await testCallback(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
}

test("validates cost submission values before accessing the database", async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/requests/1/cost-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currency: "EUR",
        laborAmount: -1,
        materials: [{ name: "", quantity: 0, unitCost: -3 }]
      })
    });
    const result = await response.json();
    assert.equal(response.status, 400);
    assert.equal(result.error, "VALIDATION_ERROR");
    assert.ok(result.fields.currency);
    assert.ok(result.fields.laborAmount);
    assert.ok(result.fields["materials[0].name"]);
  });
});

test("rejects material totals that exceed the database's exact decimal range", async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/requests/1/cost-reports`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currency: "KHR",
        laborAmount: 0,
        materials: [{
          name: "Part",
          quantity: 99999999.99,
          unitCost: 9999999999.99
        }]
      })
    });
    const result = await response.json();
    assert.equal(response.status, 400);
    assert.ok(result.fields.materials);
  });
});

test("requires manager role and an explanation when requesting cost changes", async () => {
  await withApi(async (baseUrl) => {
    const forbidden = await fetch(`${baseUrl}/requests/1/cost-reports/2/review`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-test-role": "technician"
      },
      body: JSON.stringify({ decision: "approve" })
    });
    assert.equal(forbidden.status, 403);

    const missingNote = await fetch(`${baseUrl}/requests/1/cost-reports/2/review`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-test-role": "manager"
      },
      body: JSON.stringify({ decision: "changes_requested" })
    });
    const result = await missingNote.json();
    assert.equal(missingNote.status, 400);
    assert.ok(result.fields.note);
  });
});

test("rejects invalid monthly report months", async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/reports/monthly?month=2026-13`, {
      headers: { "x-test-role": "manager" }
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "VALIDATION_ERROR");
  });
});
