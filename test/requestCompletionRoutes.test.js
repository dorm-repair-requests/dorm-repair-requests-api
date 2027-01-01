const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const db = require("../src/config/db");
const requestRoutes = require("../src/routes/requests");
const errorHandler = require("../src/middleware/errorHandler");

async function withApi(initialRequest, testCallback) {
  const state = initialRequest ? {
    id: 12,
    studentId: 8,
    technicianId: 9,
    status: "Done",
    confirmed: false,
    rating: null,
    completedAt: "2026-12-28T09:00:00Z",
    history: [{
      status: "Done",
      changed_by: "Technician",
      changed_at: "2026-12-28T09:00:00Z",
      note: null
    }]
  } : null;
  const notifications = [];
  const connectionCalls = [];
  const previousGetConnection = db.getConnection;
  const previousExecute = db.execute;

  db.getConnection = async () => ({
    beginTransaction: async () => connectionCalls.push("begin"),
    commit: async () => connectionCalls.push("commit"),
    rollback: async () => connectionCalls.push("rollback"),
    release: () => connectionCalls.push("release"),
    execute: async (sql, parameters = []) => {
      if (sql.includes("FROM requests") && sql.includes("FOR UPDATE")) {
        return [state ? [{
          student_id: state.studentId,
          technician_id: state.technicianId,
          status: state.status,
          confirmed_by_student: state.confirmed ? 1 : 0,
          rating: state.rating
        }] : [], []];
      }
      if (sql.includes("SELECT dorm_name")) {
        return [[{
          dorm_name: "Demo Dorm",
          contact_email: null,
          contact_phone: null,
          default_language: "en",
          student_edit_until: "In progress",
          student_delete_until: "Submitted",
          notifications_enabled: 1,
          photo_max_count: 5,
          photo_max_size_mb: 5
        }], []];
      }
      if (sql.includes("SELECT id FROM users WHERE dorm_id = ? AND role = 'manager'")) {
        return [[{ id: 3 }], []];
      }
      if (sql.includes("UPDATE requests SET confirmed_by_student = 1")) {
        state.confirmed = true;
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE requests SET rating = ?")) {
        state.rating = parameters[0];
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("UPDATE requests") && sql.includes("status = 'Assigned'")) {
        state.status = "Assigned";
        state.confirmed = false;
        state.rating = null;
        state.completedAt = null;
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("INSERT INTO status_history")) {
        state.history.push({
          status: "Assigned",
          changed_by: "Student",
          changed_at: "2026-12-28T10:00:00Z",
          note: parameters[2]
        });
        return [{ affectedRows: 1 }, []];
      }
      if (sql.includes("INSERT INTO notifications")) {
        notifications.push({
          userId: parameters[1],
          type: parameters[3],
          text: parameters[4]
        });
        return [{ affectedRows: 1 }, []];
      }
      throw new Error(`Unexpected connection query: ${sql}`);
    }
  });

  db.execute = async (sql) => {
    if (sql.includes("FROM requests r")) {
      return [state ? [{
        id: state.id,
        student_id: state.studentId,
        student_name: "Student",
        room_number: "B-204",
        problem_type: "plumbing",
        problem_type_label_en: "Plumbing",
        problem_type_label_km: "ប្រព័ន្ធទឹក",
        description: "The sink is leaking.",
        priority: "normal",
        status: state.status,
        technician_id: state.technicianId,
        technician_name: "Technician",
        estimated_time: null,
        confirmed_by_student: state.confirmed ? 1 : 0,
        rating: state.rating,
        created_at: "2026-12-28T08:00:00Z",
        updated_at: "2026-12-28T10:00:00Z"
      }] : [], []];
    }
    if (sql.includes("FROM status_history h")) {
      return [state ? state.history : [], []];
    }
    if (
      sql.includes("FROM request_edit_history")
      || sql.includes("FROM request_assignment_history")
      || sql.includes("FROM request_photos")
    ) {
      return [[], []];
    }
    throw new Error(`Unexpected pool query: ${sql}`);
  };

  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = {
      id: Number(req.header("x-test-user-id") || 8),
      role: req.header("x-test-role") || "student",
      dormId: 1
    };
    next();
  });
  app.use("/requests", requestRoutes);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    await testCallback(`http://127.0.0.1:${server.address().port}`, state, notifications, connectionCalls);
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
    db.getConnection = previousGetConnection;
    db.execute = previousExecute;
  }
}

async function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
}

test("confirmation, rating, and reopen are student-only and validate input", async () => {
  await withApi(null, async (baseUrl, _state, _notifications, connectionCalls) => {
    for (const [path, body] of [
      ["/confirm", {}],
      ["/rating", { rating: 5 }],
      ["/reopen", { reason: "Issue returned." }]
    ]) {
      const response = await postJson(`${baseUrl}/requests/12${path}`, body, {
        "x-test-role": "manager"
      });
      assert.equal(response.status, 403);
    }

    for (const rating of [0, 6, 3.5]) {
      const invalidRating = await postJson(`${baseUrl}/requests/12/rating`, { rating });
      assert.equal(invalidRating.status, 400);
      assert.ok((await invalidRating.json()).fields.rating);
    }

    const longReason = await postJson(`${baseUrl}/requests/12/reopen`, {
      reason: "x".repeat(501)
    });
    assert.equal(longReason.status, 400);
    assert.ok((await longReason.json()).fields.reason);
    assert.deepEqual(connectionCalls, []);
  });
});

test("student can confirm and rate a completed request once, then reopen it", async () => {
  await withApi({ id: 12 }, async (baseUrl, state, notifications, connectionCalls) => {
    const confirmed = await postJson(`${baseUrl}/requests/12/confirm`, {});
    assert.equal(confirmed.status, 200);
    assert.equal((await confirmed.json()).confirmedByStudent, true);
    assert.equal(state.confirmed, true);

    const rated = await postJson(`${baseUrl}/requests/12/rating`, { rating: 4 });
    assert.equal(rated.status, 200);
    assert.equal((await rated.json()).rating, 4);

    const duplicateRating = await postJson(`${baseUrl}/requests/12/rating`, { rating: 5 });
    assert.equal(duplicateRating.status, 409);
    assert.equal((await duplicateRating.json()).error, "RATING_ALREADY_SUBMITTED");

    const reopened = await postJson(`${baseUrl}/requests/12/reopen`, {
      reason: "The leak came back."
    });
    const result = await reopened.json();
    assert.equal(reopened.status, 200);
    assert.equal(result.status, "Assigned");
    assert.equal(result.confirmedByStudent, false);
    assert.equal(result.rating, null);
    assert.equal(result.history.at(-1).note, "The leak came back.");
    assert.equal(state.completedAt, null);
    assert.deepEqual(notifications.map(({ userId, type }) => [userId, type]), [
      [3, "reopened"],
      [9, "reopened"]
    ]);
    assert.deepEqual(notifications.map(({ text }) => text), [
      "Request DF-0012 was reopened by the student.",
      "Request DF-0012 was reopened and assigned to you again."
    ]);
    assert.equal(connectionCalls.filter((call) => call === "commit").length, 3);
    assert.equal(connectionCalls.filter((call) => call === "rollback").length, 1);
  });
});

test("confirmation requires the owner's completed request and rate requires confirmation", async () => {
  await withApi({ id: 12 }, async (baseUrl, state) => {
    const wrongOwner = await postJson(`${baseUrl}/requests/12/confirm`, {}, {
      "x-test-user-id": "99"
    });
    assert.equal(wrongOwner.status, 403);

    state.status = "In progress";
    const notDone = await postJson(`${baseUrl}/requests/12/confirm`, {});
    assert.equal(notDone.status, 409);
    assert.equal((await notDone.json()).error, "INVALID_TRANSITION");

    const cannotReopen = await postJson(`${baseUrl}/requests/12/reopen`, {});
    assert.equal(cannotReopen.status, 409);
    assert.equal((await cannotReopen.json()).error, "INVALID_TRANSITION");

    state.status = "Done";
    const notConfirmed = await postJson(`${baseUrl}/requests/12/rating`, { rating: 3 });
    assert.equal(notConfirmed.status, 409);
    assert.equal((await notConfirmed.json()).error, "INVALID_TRANSITION");
  });
});
