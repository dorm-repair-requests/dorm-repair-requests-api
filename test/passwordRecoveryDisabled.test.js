const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { once } = require("node:events");
const path = require("node:path");
const { test } = require("node:test");
const app = require("../src/app");

test("password-help pages direct locked-out users to their dorm manager", (t) => {
  const frontend = path.resolve(__dirname, "../../frontend");
  if (!existsSync(path.join(frontend, "login.html"))) {
    t.skip("Standalone backend repo: sibling frontend directory not present.");
    return;
  }
  const loginPage = readFileSync(path.join(frontend, "login.html"), "utf8");
  assert.match(loginPage, /Forgot your password\? Contact your dorm manager to reset it\./);

  for (const pageName of ["forgot-password.html", "reset-password.html"]) {
    const page = readFileSync(path.join(frontend, pageName), "utf8");
    assert.match(page, /Contact your dorm manager/);
    assert.doesNotMatch(page, /<form\b/i);
  }
});

test("password recovery is unavailable to unauthenticated dorm users", async () => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;

  try {
    for (const [path, body] of [
      ["/forgot-password", { email: "member@example.com" }],
      ["/reset-password", {
        token: "a".repeat(64),
        newPassword: "DormFixNewPassword123"
      }]
    ]) {
      const response = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error, "UNAUTHORIZED");
    }
  } finally {
    server.close();
  }
});
