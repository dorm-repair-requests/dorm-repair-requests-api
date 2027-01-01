const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const path = require("node:path");
const express = require("express");
const { test } = require("node:test");
const app = require("../src/app");
const config = require("../src/config/env");
const db = require("../src/config/db");
const errorHandler = require("../src/middleware/errorHandler");
const platformRouter = require("../src/routes/platform");
const usersRouter = require("../src/routes/users");

test("public dorm branding images are accessible without auth and return 404 when missing on disk", async () => {
  const previousExecute = db.execute;
  const previousReadFile = fs.readFile;
  const validPng = Buffer.from("89504e470d0a1a0a", "hex");

  db.execute = async (sql, parameters = []) => {
    if (sql.includes("FROM dorms WHERE slug = ?")) {
      return [parameters[0] === "maple-house" ? [{ id: 5 }] : [], []];
    }
    if (sql.includes("FROM dorm_branding WHERE dorm_id = ?")) {
      if (sql.includes("logo_file")) {
        return [[{ file_name: "0123456789abcdef0123456789abcdef.png", mime_type: "image/png" }], []];
      }
      return [[{ file_name: "fedcba9876543210fedcba9876543210.jpg", mime_type: "image/jpeg" }], []];
    }
    throw new Error(`Unexpected branding test query: ${sql}`);
  };
  fs.readFile = async (filePath) => {
    if (path.basename(filePath) === "0123456789abcdef0123456789abcdef.png") {
      return validPng;
    }
    const err = new Error("ENOENT");
    err.code = "ENOENT";
    throw err;
  };

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const logoResponse = await fetch(`${baseUrl}/dorms/maple-house/branding/logo`);
    assert.equal(logoResponse.status, 200);
    assert.equal(logoResponse.headers.get("content-type"), "image/png");

    const missingBgResponse = await fetch(`${baseUrl}/dorms/maple-house/branding/background`);
    assert.equal(missingBgResponse.status, 404);
  } finally {
    db.execute = previousExecute;
    fs.readFile = previousReadFile;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});

test("platform plan usage CSV formats Date objects as UTC ISO 8601", async () => {
  const previousExecute = db.execute;
  db.execute = async (sql) => {
    if (sql.includes("LEFT JOIN subscriptions current_subscription")) {
      return [[{
        id: 1,
        name: "Maple House",
        slug: "maple-house",
        status: "active",
        subscription_state: "active",
        subscription_ends_at: new Date("2027-12-31T01:03:06.000Z"),
        cancel_at_period_end: 0,
        plan_name: "Pro",
        max_students: 200,
        max_technicians: 10,
        active_students: 4,
        active_technicians: 2
      }], []];
    }
    if (sql.includes("SUM(amount)")) {
      return [[{ approved_count: 0, approved_usd: "0.00" }], []];
    }
    if (sql.includes("cancel_at_period_end = 1")) {
      return [[{ count: 0 }], []];
    }
    return [[], []];
  };

  const testApp = express();
  testApp.use((req, res, next) => {
    req.user = { id: 1, role: "platform_admin" };
    next();
  });
  testApp.use("/platform", platformRouter);
  testApp.use(errorHandler);

  const server = testApp.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/platform`;

  try {
    const response = await fetch(`${baseUrl}/reports/export.csv?report=plan_usage&from=2027-01-01&to=2027-01-31`);
    assert.equal(response.status, 200);
    const csv = await response.text();
    assert.match(csv, /"2027-12-31T01:03:06Z"/);
    assert.ok(!csv.includes("GMT"));
  } finally {
    db.execute = previousExecute;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});

test("setUserStatus rolls back the transaction when the target user is not found", async () => {
  const previousGetConnection = db.getConnection;
  let rolledBack = 0;
  let released = 0;

  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() { rolledBack += 1; },
    release() { released += 1; },
    async execute() {
      return [[], []];
    }
  });

  const testApp = express();
  testApp.use(express.json());
  testApp.use((req, res, next) => {
    req.user = { id: 1, role: "manager", dormId: 1 };
    next();
  });
  testApp.use("/users", usersRouter);
  testApp.use(errorHandler);

  const server = testApp.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/users`;

  try {
    const response = await fetch(`${baseUrl}/999/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false })
    });
    assert.equal(response.status, 404);
    assert.equal(rolledBack, 1);
    assert.equal(released, 1);
  } finally {
    db.getConnection = previousGetConnection;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});

test("branding rejects background uploads and supports removing the dorm logo", async () => {
  const brandingRouter = require("../src/routes/branding");
  const previousExecute = db.execute;
  const previousUnlink = fs.unlink;
  let clearedLogo = false;
  let unlinkedFile = null;

  db.execute = async (sql) => {
    if (sql.includes("plans.can_use_branding")) {
      return [[{ can_use_branding: 1, can_custom_primary_color: 1, can_hide_powered_by: 0 }], []];
    }
    if (sql.includes("LEFT JOIN dorm_branding ON dorm_branding.dorm_id = dorms.id")) {
      return [[{
        brand_name: "Maple House",
        logo_file: "0123456789abcdef0123456789abcdef.png",
        primary_color: "#2563EB",
        dorm_name: "Maple House"
      }], []];
    }
    if (sql.includes("SET logo_file = NULL, logo_mime_type = NULL")) {
      clearedLogo = true;
      return [{ affectedRows: 1 }, []];
    }
    throw new Error(`Unexpected branding logo test query: ${sql}`);
  };
  fs.unlink = async (targetPath) => {
    unlinkedFile = path.basename(targetPath);
  };

  const testApp = express();
  testApp.use((req, res, next) => {
    req.user = { id: 1, role: "manager", dormId: 5 };
    next();
  });
  testApp.use("/branding", brandingRouter);
  testApp.use(errorHandler);

  const server = testApp.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/branding`;

  try {
    const form = new FormData();
    form.append("brandName", "Maple House");
    form.append("primaryColor", "#2563EB");
    form.append("background", new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" }), "bg.png");
    const bgReject = await fetch(baseUrl, { method: "PUT", body: form });
    assert.equal(bgReject.status, 400);

    const deleteLogoRes = await fetch(`${baseUrl}/logo`, { method: "DELETE" });
    assert.equal(deleteLogoRes.status, 200);
    const body = await deleteLogoRes.json();
    assert.equal(body.data.logoUrl, null);
    assert.equal(body.data.backgroundUrl, null);
    assert.equal(body.data.canCustomPrimaryColor, true);
    assert.equal(clearedLogo, true);
    assert.equal(unlinkedFile, "0123456789abcdef0123456789abcdef.png");
  } finally {
    db.execute = previousExecute;
    fs.unlink = previousUnlink;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});
