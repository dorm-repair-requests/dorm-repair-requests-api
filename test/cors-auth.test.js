const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const { auth } = require("../src/middleware/auth");

test("CORS preflight allows PATCH and Authorization", async () => {
  process.env.CORS_ORIGIN = "http://localhost:5500";
  const app = require("../src/app");
  const server = app.listen(0);

  await new Promise(resolve => server.once("listening", resolve));

  try {
    const address = server.address();
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/requests/1/status`,
      {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:5500",
          "Access-Control-Request-Method": "PATCH",
          "Access-Control-Request-Headers": "authorization"
        }
      }
    );

    assert.equal(response.status, 204);
    assert.equal(
      response.headers.get("access-control-allow-origin"),
      "http://localhost:5500"
    );
    assert.match(
      response.headers.get("access-control-allow-methods"),
      /PATCH/
    );
    assert.match(
      response.headers.get("access-control-allow-headers").toLowerCase(),
      /authorization/
    );
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test("auth middleware accepts a Bearer token for a PATCH request", () => {
  process.env.JWT_SECRET = "cors-auth-test-secret";
  const token = jwt.sign(
    { id: 8, role: "technician" },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );

  const request = {
    method: "PATCH",
    get(headerName) {
      return headerName === "Authorization"
        ? `Bearer ${token}`
        : undefined;
    }
  };

  let called = false;
  let middlewareError;

  auth(request, {}, error => {
    called = true;
    middlewareError = error;
  });

  assert.equal(called, true);
  assert.equal(middlewareError, undefined);
  assert.deepEqual(request.user, { id: 8, role: "technician" });
});
