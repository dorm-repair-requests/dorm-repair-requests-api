const assert = require("node:assert/strict");
const { once } = require("node:events");
const bcrypt = require("bcryptjs");
const { test } = require("node:test");
const app = require("../src/app");
const config = require("../src/config/env");
const db = require("../src/config/db");

test("tenant branding and login resolve one dorm, while cross-dorm data stays hidden", async () => {
  const previousExecute = db.execute;
  const previousJwtSecret = config.jwtSecret;
  const calls = [];
  const passwordHash = bcrypt.hashSync("DormFix123!", 4);
  const dorm = { id: 2, name: "Dorm B", slug: "dorm-b" };
  const user = {
    id: 20,
    name: "Dorm B Manager",
    login: "manager",
    password_hash: passwordHash,
    role: "manager",
    room_number: null,
    phone_number: null,
    is_active: 1,
    must_change_password: 0,
    profile_photo_file: null,
    dorm_id: 2,
    dorm_slug: "dorm-b"
  };
  const settings = {
    dorm_name: "Dorm B",
    contact_email: null,
    contact_phone: null,
    default_language: "en",
    student_edit_until: "In progress",
    student_delete_until: "Submitted",
    notifications_enabled: 1,
    photo_max_count: 5,
    photo_max_size_mb: 5
  };

  config.jwtSecret = "tenant-isolation-test-secret";
  db.execute = async (sql, parameters = []) => {
    calls.push({ sql, parameters });

    if (sql.includes("WHERE (users.login = ? OR LOWER(users.email) = LOWER(?))")) {
      return [parameters[2] === dorm.slug ? [user] : [], []];
    }
    if (sql.includes("SELECT users.name, users.role, users.dorm_id")) {
      return [[{
        name: user.name,
        role: user.role,
        dorm_id: user.dorm_id,
        is_active: user.is_active,
        must_change_password: user.must_change_password,
        dorm_slug: user.dorm_slug
      }], []];
    }
    if (sql.includes("FROM dorms") && sql.includes("WHERE slug = ?")) {
      return [parameters[0] === dorm.slug ? [dorm] : [], []];
    }
    if (sql.includes("FROM system_settings")) {
      return [[settings], []];
    }
    if (sql.includes("LEFT JOIN dorm_branding") && sql.includes("dorms.id = ?")) {
      return [[{
        brand_name: "Dorm B",
        logo_file: null,
        background_file: null,
        primary_color: "#5B45F5",
        dorm_slug: "dorm-b",
        dorm_name: "Dorm B"
      }], []];
    }
    if (sql.includes("FROM dorm_branding")) {
      if (sql.includes("SELECT brand_name")) {
        return [[{
          brand_name: "Maple House",
          logo_file: "dorm-logo.png",
          background_file: null,
          primary_color: "#123ABC"
        }], []];
      }
      return [[{
        logo_file: null,
        logo_mime_type: null,
        background_file: null,
        background_mime_type: null
      }], []];
    }
    if (sql.includes("FROM subscriptions") && sql.includes("plans.can_use_branding")) {
      return [[{
        can_use_branding: 1,
        can_custom_primary_color: 1,
        can_hide_powered_by: 1
      }], []];
    }
    if (sql.includes("INSERT INTO dorm_branding")) {
      return [{ affectedRows: 1 }, []];
    }
    if (sql.includes("SELECT slug FROM dorms")) {
      return [[{ slug: "dorm-b" }], []];
    }
    if (sql.includes("FROM problem_categories")) {
      return [[{
        category_key: "plumbing",
        label_en: "Plumbing",
        label_km: "ប្រព័ន្ធទឹក",
        is_active: 1,
        is_builtin: 1,
        sort_order: 1
      }], []];
    }
    if (sql.includes("FROM request_photos p")) {
      return [[], []];
    }
    if (sql.includes("FROM requests r") && sql.includes("WHERE r.id = ?")) {
      if (parameters[0] !== 124 || parameters[1] !== 2) {
        return [[], []];
      }
      return [[{
        id: 124,
        student_id: 21,
        student_name: "Dorm B Student",
        room_number: "B-204",
        problem_type: "plumbing",
        problem_type_label_en: "Plumbing",
        problem_type_label_km: "ប្រព័ន្ធទឹក",
        description: "The sink is leaking.",
        priority: "normal",
        status: "Submitted",
        technician_id: null,
        technician_name: null,
        estimated_time: null,
        confirmed_by_student: 0,
        rating: null,
        created_at: "2026-12-28T08:00:00Z",
        updated_at: "2026-12-28T08:00:00Z"
      }], []];
    }
    if (
      sql.includes("FROM status_history h")
      || sql.includes("FROM request_edit_history e")
      || sql.includes("FROM request_assignment_history assignment")
      || sql.includes("FROM request_photos")
    ) {
      return [[], []];
    }
    if (sql.includes("FROM requests") && sql.includes("WHERE id = ? AND dorm_id = ?")) {
      return [[], []];
    }
    if (sql.includes("FROM notifications")) {
      return [[], []];
    }
    if (sql.includes("FROM request_cost_reports report")) {
      return [[], []];
    }
    if (sql.includes("COUNT(*) AS total") && sql.includes("FROM requests request")) {
      return [[{ total: 0 }], []];
    }
    if (sql.includes("FROM (")) {
      return [[], []];
    }
    if (sql.includes("FROM requests request")) {
      return [[], []];
    }
    if (sql.includes("FROM users")) {
      return [[], []];
    }
    if (sql.includes("subscription_count") && sql.includes("FROM subscriptions")) {
      return [[{
        subscription_count: 0,
        has_current: null,
        within_grace: null
      }], []];
    }
    throw new Error(`Unexpected tenant test query: ${sql}`);
  };

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  try {
    const brandingResponse = await fetch(`${baseUrl}/dorms/dorm-b/branding`);
    assert.equal(brandingResponse.status, 200);
    assert.deepEqual(await brandingResponse.json(), {
      dormSlug: "dorm-b",
      dormName: "Maple House",
      primaryColor: "#123ABC",
      logoUrl: "/api/dorms/dorm-b/branding/logo",
      backgroundUrl: null
    });

    const configResponse = await fetch(`${baseUrl}/auth/config?dorm=dorm-b`);
    assert.equal(configResponse.status, 200);
    const publicConfig = await configResponse.json();
    assert.equal(publicConfig.systemSettings.dormName, "Dorm B");
    assert.deepEqual(publicConfig.branding, {
      brandName: "Maple House",
      primaryColor: "#123ABC",
      logoUrl: "/api/dorms/dorm-b/branding/logo",
      backgroundUrl: null
    });

    const loginResponse = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dormSlug: "dorm-b",
        login: "manager",
        password: "DormFix123!"
      })
    });
    assert.equal(loginResponse.status, 200);
    const login = await loginResponse.json();
    assert.equal(login.user.dormSlug, "dorm-b");
    assert.equal(login.systemSettings.dormName, "Dorm B");

    const ownBranding = await fetch(`${baseUrl}/branding`, {
      headers: { Authorization: `Bearer ${login.token}` }
    });
    assert.equal(ownBranding.status, 200);

    const headers = {
      Authorization: `Bearer ${login.token}`,
      "x-dorm-id": "1"
    };
    const foreignRoutes = [
      "/requests/123?dormId=1",
      "/requests/123/photos/456",
      "/requests/123/messages",
      "/requests/123/cost-reports",
      "/notifications/456/read"
    ];
    for (const route of foreignRoutes) {
      const response = await fetch(`${baseUrl}${route}`, {
        method: route.endsWith("/read") ? "PATCH" : "GET",
        headers
      });
      assert.equal(response.status, 404, `${route} should not reveal another dorm's data`);
    }

    const requests = calls.filter(({ sql }) => (
      sql.includes("FROM requests r") && sql.includes("WHERE r.id = ?")
    ));
    assert.ok(requests.length >= 1);
    assert.ok(requests.every(({ parameters }) => parameters.includes(2)));

    const photoQuery = calls.find(({ sql }) => sql.includes("FROM request_photos p"));
    assert.deepEqual(photoQuery.parameters, [123, 456, 2]);

    const pendingReviews = await fetch(`${baseUrl}/reports/pending-cost-reviews`, { headers });
    assert.equal(pendingReviews.status, 200);
    const reviewQuery = calls.find(({ sql }) => sql.includes("FROM request_cost_reports report"));
    assert.match(reviewQuery.sql, /category\.dorm_id = request\.dorm_id/);
    assert.deepEqual(reviewQuery.parameters, [2]);

    const monthlyReport = await fetch(`${baseUrl}/reports/monthly?month=2026-12`, { headers });
    assert.equal(monthlyReport.status, 200);
    assert.ok(calls.some(({ sql, parameters }) => (
      sql.includes("WHERE request.dorm_id = ?") && parameters[0] === 2
    )));

    const ownRequest = await fetch(`${baseUrl}/requests/124`, { headers });
    assert.equal(ownRequest.status, 200);
    for (const table of ["status_history h", "request_edit_history e", "request_assignment_history assignment"]) {
      const historyQuery = calls.find(({ sql }) => sql.includes(`FROM ${table}`));
      assert.match(historyQuery.sql, /request\.dorm_id = \?/);
      assert.equal(historyQuery.parameters[0], 2);
    }

    const userList = await fetch(`${baseUrl}/users`, { headers });
    assert.equal(userList.status, 200);
    const usersQuery = calls.find(({ sql }) => (
      sql.includes("FROM users") && sql.includes("WHERE users.dorm_id = ?")
    ));
    assert.deepEqual(usersQuery.parameters, [2]);

    const ownNotifications = await fetch(`${baseUrl}/notifications`, { headers });
    assert.equal(ownNotifications.status, 200);
    const notificationsQuery = calls.find(({ sql }) => (
      sql.includes("FROM notifications n") && sql.includes("ORDER BY n.created_at DESC")
    ));
    assert.deepEqual(notificationsQuery.parameters, [2, 20]);

    const foreignUserPhoto = await fetch(`${baseUrl}/users/1/photo`, { headers });
    assert.equal(foreignUserPhoto.status, 404);
    const profilePhotoQuery = calls.find(({ sql }) => (
      sql.includes("profile_photo_file") && sql.includes("WHERE id = ? AND dorm_id = ?")
    ));
    assert.deepEqual(profilePhotoQuery.parameters, [1, 2]);
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, "close");
    db.execute = previousExecute;
    config.jwtSecret = previousJwtSecret;
  }
});
