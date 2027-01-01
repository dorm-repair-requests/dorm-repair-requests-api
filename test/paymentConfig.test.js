const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { test } = require("node:test");

test("payment-link configuration rejects non-HTTPS URLs", () => {
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      "process.env.KHQR_PAYMENT_URL = 'http://pay.ababank.com/example'; require('./src/config/env');"
    ],
    {
      cwd: path.resolve(__dirname, ".."),
      encoding: "utf8"
    }
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /KHQR_PAYMENT_URL must be a valid HTTPS URL/);
});
