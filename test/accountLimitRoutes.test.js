const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const usersRouter = require("../src/routes/users");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("account creation and activation enforce the active plan limit", async () => {
  const previousGetConnection = db.getConnection;
  const state = {
    activeStudents: 50,
    activeTechnicians: 3,
    studentLimit: 50,
    technicianLimit: 3,
    targetRole: "student",
    targetActive: false
  };

  db.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, parameters = []) {
      if (sql.includes("FROM subscriptions") && sql.includes("plans.max_students")) {
        return [[{
          plan_code: "starter",
          plan_name: "Starter",
          max_students: state.studentLimit,
          max_technicians: state.technicianLimit
        }], []];
      }
      if (sql.includes("COUNT(*) AS account_count")) {
        return [[{
          account_count: parameters[1] === "student"
            ? state.activeStudents
            : state.activeTechnicians
        }], []];
      }
      if (sql.includes("SELECT id FROM users")) {
        return [[{ id: 8 }], []];
      }
      if (sql.includes("SELECT role, is_active FROM users")) {
        return [[{ role: state.targetRole, is_active: state.targetActive ? 1 : 0 }], []];
      }
      if (sql.includes("INSERT INTO users")) {
        state.activeStudents += 1;
        return [{ insertId: 9 }, []];
      }
      if (sql.includes("UPDATE users")) {
        if (parameters[0] === 1) {
          state.targetActive = true;
          state.activeStudents += 1;
        }
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("SELECT id, name, login, role")) {
        return [[{
          id: 9,
          name: "New Student",
          login: "new.student",
          role: "student",
          room_number: "B-204",
          phone_number: null,
          is_active: 1,
          must_change_password: 1,
          created_at: "2026-12-29T03:00:00Z"
        }], []];
      }
      return [{ affectedRows: 1 }, []];
    }
  });

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: 3, dormId: 1, role: "manager" };
    next();
  });
  app.use("/users", usersRouter);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/users`;

  try {
    const createResponse = await fetch(`${baseUrl}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "New Student",
        login: "new.student",
        role: "student",
        roomNumber: "B-204",
        temporaryPassword: "DormFixTemporary123"
      })
    });
    assert.equal(createResponse.status, 409);
    const createBody = await createResponse.json();
    assert.equal(createBody.error, "PLAN_LIMIT_REACHED");
    assert.equal(createBody.fields.limit, 50);
    assert.equal(createBody.fields.upgradeUrl, "/staff/billing.html");

    const activateResponse = await fetch(`${baseUrl}/8/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: true })
    });
    assert.equal(activateResponse.status, 409);
    assert.equal((await activateResponse.json()).error, "PLAN_LIMIT_REACHED");

    state.activeStudents = 49;
    const belowLimitResponse = await fetch(`${baseUrl}/8/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: true })
    });
    assert.equal(belowLimitResponse.status, 200);
  } finally {
    db.getConnection = previousGetConnection;
    server.close();
  }
});
