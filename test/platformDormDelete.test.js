const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const platformRouter = require("../src/routes/platform");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("platform admin can delete a non-demo dorm and demo-dorm is protected", async () => {
  const previousGetConnection = db.getConnection;
  const dorms = new Map([
    [12, { id: 12, name: "Maple House", slug: "maple-house" }],
    [1, { id: 1, name: "Demo Dorm", slug: "demo-dorm" }]
  ]);
  const state = { committed: 0, rolledBack: 0, queries: [] };

  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() { state.committed += 1; },
    async rollback() { state.rolledBack += 1; },
    release() {},
    async execute(sql, parameters = []) {
      state.queries.push(sql);
      const dormId = Number(parameters[0]);
      if (sql.includes("SELECT id, name, slug FROM dorms")) {
        const dorm = dorms.get(dormId);
        return [dorm ? [{ ...dorm }] : [], []];
      }
      if (sql.startsWith("SELECT ")) {
        return [[], []];
      }
      if (sql.includes("DELETE FROM dorms WHERE id = ?")) {
        dorms.delete(dormId);
        return [{ affectedRows: 1 }, []];
      }
      if (sql.startsWith("DELETE ") || sql.startsWith("UPDATE ")) {
        return [{ affectedRows: 0 }, []];
      }
      throw new Error(`Unexpected dorm delete query: ${sql}`);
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
  const baseUrl = `http://127.0.0.1:${server.address().port}/platform/dorms`;

  try {
    const deleteResponse = await fetch(`${baseUrl}/12`, { method: "DELETE" });
    assert.equal(deleteResponse.status, 200);
    const deleted = await deleteResponse.json();
    assert.equal(deleted.id, 12);
    assert.equal(deleted.slug, "maple-house");
    assert.equal(dorms.has(12), false);

    const notFoundResponse = await fetch(`${baseUrl}/12`, { method: "DELETE" });
    assert.equal(notFoundResponse.status, 404);

    const protectedResponse = await fetch(`${baseUrl}/1`, { method: "DELETE" });
    assert.equal(protectedResponse.status, 409);
    assert.equal((await protectedResponse.json()).error, "DEMO_DORM_PROTECTED");
    assert.equal(dorms.has(1), true);

    const forbiddenResponse = await fetch(`${baseUrl}/1`, {
      method: "DELETE",
      headers: { "x-test-role": "manager" }
    });
    assert.equal(forbiddenResponse.status, 403);

    assert.equal(state.committed, 1);
    assert.equal(state.rolledBack, 2);
    assert.ok(state.queries.some((sql) => sql.includes("SET rep.supersedes_id = NULL")));
    assert.ok(state.queries.some((sql) => sql.includes("DELETE FROM dorms WHERE id = ?")));
  } finally {
    db.getConnection = previousGetConnection;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});
