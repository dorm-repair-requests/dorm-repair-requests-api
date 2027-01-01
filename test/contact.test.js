const assert = require("node:assert/strict");
const { once } = require("node:events");
const { test } = require("node:test");
const app = require("../src/app");
const db = require("../src/config/db");
const emailService = require("../src/services/email");

test("public contact messages are validated and emailed to active platform admins", async () => {
  const previousExecute = db.execute;
  const previousSendContactMessage = emailService.sendContactMessage;
  const state = {
    admins: [
      { email: "admin@example.com" },
      { email: "second-admin@example.com" }
    ],
    queries: 0,
    deliveries: []
  };

  db.execute = async (sql) => {
    state.queries += 1;
    assert.match(sql, /FROM platform_admins/);
    assert.match(sql, /WHERE is_active = 1/);
    return [state.admins, []];
  };
  emailService.sendContactMessage = async (details) => {
    state.deliveries.push(details);
  };

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/contact`;
  const submit = (body) => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  try {
    const response = await submit({
      name: "  Casey Resident ",
      email: "CASEY@example.com",
      subject: "  Product question ",
      message: "  Could you tell me more about DormFix?  "
    });
    assert.equal(response.status, 202);
    assert.deepEqual(state.deliveries[0], {
      to: ["admin@example.com", "second-admin@example.com"],
      name: "Casey Resident",
      email: "casey@example.com",
      subject: "Product question",
      message: "Could you tell me more about DormFix?"
    });

    const invalidResponse = await submit({
      name: "Casey",
      email: "casey@example.com",
      subject: "Question",
      message: "short"
    });
    assert.equal(invalidResponse.status, 400);
    assert.equal(state.queries, 1);
    assert.equal(state.deliveries.length, 1);

    state.admins = [];
    const unavailableResponse = await submit({
      name: "Casey Resident",
      email: "casey@example.com",
      subject: "Another question",
      message: "Please let me know more about the platform."
    });
    assert.equal(unavailableResponse.status, 503);
    assert.equal((await unavailableResponse.json()).error, "CONTACT_UNAVAILABLE");
    assert.equal(state.deliveries.length, 1);
  } finally {
    db.execute = previousExecute;
    emailService.sendContactMessage = previousSendContactMessage;
    server.close();
  }
});
