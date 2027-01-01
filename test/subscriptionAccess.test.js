const assert = require("node:assert/strict");
const { test } = require("node:test");
const db = require("../src/config/db");
const { enforceSubscriptionAccess } = require("../src/middleware/subscriptionAccess");

test("subscription expiry blocks writes after grace but allows them during grace", async () => {
  const originalExecute = db.execute;
  const request = {
    user: { role: "manager", dormId: 42 },
    method: "POST",
    path: "/requests"
  };
  const evaluate = async (aggregate) => {
    db.execute = async () => [[aggregate], []];
    let receivedError;
    await enforceSubscriptionAccess(request, {}, (error) => {
      receivedError = error;
    });
    return receivedError;
  };

  try {
    const expiredError = await evaluate({
      subscription_count: 1,
      has_current: 0,
      within_grace: 0
    });
    assert.equal(expiredError.code, "SUBSCRIPTION_READ_ONLY");

    assert.equal(await evaluate({
      subscription_count: 1,
      has_current: 0,
      within_grace: 1
    }), undefined);

    assert.equal(await evaluate({
      subscription_count: 0,
      has_current: null,
      within_grace: null
    }), undefined);
  } finally {
    db.execute = originalExecute;
  }
});
