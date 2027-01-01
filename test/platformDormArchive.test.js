const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const platformRouter = require("../src/routes/platform");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("platform admin can archive and restore a dorm without deleting its records", async () => {
  const previousGetConnection = db.getConnection;
  const dorms = new Map([
    [12, { id: 12, slug: "test-dorm", status: "active", archived_at: null }],
    [1, { id: 1, slug: "demo-dorm", status: "active", archived_at: null }]
  ]);
  const state = { committed: 0, rolledBack: 0, updates: [] };

  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() { state.committed += 1; },
    async rollback() { state.rolledBack += 1; },
    release() {},
    async execute(sql, parameters = []) {
      const dormId = Number(parameters[0]);
      if (sql.includes("SELECT id, slug, status, archived_at FROM dorms")) {
        const dorm = dorms.get(dormId);
        return [dorm ? [{ ...dorm }] : [], []];
      }
      if (sql.includes("UPDATE dorms SET status = 'suspended'")) {
        state.updates.push(sql);
        const dorm = dorms.get(dormId);
        dorm.status = "suspended";
        dorm.archived_at = new Date("2026-12-31T00:00:00.000Z");
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE dorms SET archived_at = NULL")) {
        state.updates.push(sql);
        const dorm = dorms.get(dormId);
        dorm.archived_at = null;
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`Unexpected dorm archive query: ${sql}`);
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
  const baseUrl = `http://127.0.0.1:${server.address().port}/platform/dorms`;

  try {
    const archiveResponse = await fetch(`${baseUrl}/12/archive`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true })
    });
    assert.equal(archiveResponse.status, 200);
    const archived = await archiveResponse.json();
    assert.equal(archived.archived, true);
    assert.equal(dorms.get(12).status, "suspended");
    assert.ok(dorms.get(12).archived_at);

    const duplicateArchiveResponse = await fetch(`${baseUrl}/12/archive`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true })
    });
    assert.equal(duplicateArchiveResponse.status, 409);

    const restoreResponse = await fetch(`${baseUrl}/12/archive`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: false })
    });
    assert.equal(restoreResponse.status, 200);
    const restored = await restoreResponse.json();
    assert.equal(restored.archived, false);
    assert.equal(dorms.get(12).archived_at, null);
    assert.equal(dorms.get(12).status, "suspended");

    const protectedResponse = await fetch(`${baseUrl}/1/archive`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true })
    });
    assert.equal(protectedResponse.status, 409);
    assert.equal(dorms.get(1).archived_at, null);
    assert.equal(state.committed, 2);
    assert.equal(state.rolledBack, 2);
    assert.equal(state.updates.length, 2);
    assert.ok(state.updates.every((sql) => sql.startsWith("UPDATE dorms")));
  } finally {
    db.getConnection = previousGetConnection;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});
