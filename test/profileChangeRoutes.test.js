const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const { test } = require("node:test");
const usersRouter = require("../src/routes/users");
const errorHandler = require("../src/middleware/errorHandler");
const db = require("../src/config/db");

test("profile change routes validate student input and enforce roles", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = {
      id: 3,
      dormId: 1,
      role: req.header("x-test-role") || "student"
    };
    next();
  });
  app.use("/users", usersRouter);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/users`;

  try {
    const invalidSubmission = await fetch(`${baseUrl}/me/profile-change`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Sok Dara",
        roomNumber: "B-204",
        phoneNumber: "1".repeat(31)
      })
    });
    assert.equal(invalidSubmission.status, 400);
    assert.equal((await invalidSubmission.json()).fields.phoneNumber, "Phone number cannot exceed 30 characters.");

    const managerCannotSubmit = await fetch(`${baseUrl}/me/profile-change`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-test-role": "manager"
      },
      body: JSON.stringify({ name: "Sok Dara", roomNumber: "B-204" })
    });
    assert.equal(managerCannotSubmit.status, 403);

    const studentCannotReview = await fetch(`${baseUrl}/profile-change-requests/1`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-test-role": "student"
      },
      body: JSON.stringify({ decision: "approve" })
    });
    assert.equal(studentCannotReview.status, 403);

    const studentCannotViewAnotherProfilePhoto = await fetch(`${baseUrl}/8/photo`, {
      headers: { "x-test-role": "student" }
    });
    assert.equal(studentCannotViewAnotherProfilePhoto.status, 403);
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});

test("manager profile change list includes user profile photo URL and account profile fields", async () => {
  const previousExecute = db.execute;
  db.execute = async (sql) => {
    if (sql.includes("FROM profile_change_requests AS change_request")) {
      return [[
        {
          id: 7,
          user_id: 14,
          requested_name: "Sok Dara Updated",
          requested_room_number: "B-205",
          requested_phone_number: "012345678",
          status: "pending",
          created_at: "2027-01-01T01:00:00Z",
          reviewed_at: null,
          current_name: "Sok Dara",
          current_room_number: "B-204",
          current_phone_number: null,
          login: "student01",
          user_role: "student",
          user_is_active: 1,
          user_must_change_password: 0,
          user_profile_photo_file: "avatar.png",
          user_created_at: "2026-12-01T00:00:00Z"
        },
        {
          id: 8,
          user_id: 15,
          requested_name: "Maly Sopheak",
          requested_room_number: "A-104",
          requested_phone_number: null,
          status: "pending",
          created_at: "2027-01-01T02:00:00Z",
          reviewed_at: null,
          current_name: "Maly Sopheak",
          current_room_number: "A-103",
          current_phone_number: null,
          login: "student02",
          user_role: "student",
          user_is_active: 1,
          user_must_change_password: 1,
          user_profile_photo_file: null,
          user_created_at: "2026-12-02T00:00:00Z"
        }
      ], []];
    }
    throw new Error(`Unexpected profile change query: ${sql}`);
  };

  const app = express();
  app.use((req, res, next) => {
    req.user = { id: 1, dormId: 1, role: "manager" };
    next();
  });
  app.use("/users", usersRouter);
  app.use(errorHandler);

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/users`;

  try {
    const response = await fetch(`${baseUrl}/profile-change-requests`);
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.length, 2);
    assert.equal(data[0].profilePhotoUrl, "/api/users/14/photo");
    assert.equal(data[0].role, "student");
    assert.equal(data[0].active, true);
    assert.equal(data[0].mustChangePassword, false);
    assert.equal(data[0].accountCreatedAt, "2026-12-01T00:00:00Z");
    assert.equal(data[1].profilePhotoUrl, null);
    assert.equal(data[1].mustChangePassword, true);
  } finally {
    db.execute = previousExecute;
    server.close();
    server.closeAllConnections();
    await once(server, "close");
  }
});
