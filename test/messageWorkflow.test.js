const assert = require("node:assert/strict");
const { test } = require("node:test");
const getAccessibleRequest = require("../src/services/requestAccess");
const { messageRecipientIds } = require("../src/services/messageWorkflow");

function requestExecutor(row) {
  return {
    async execute(_sql, parameters) {
      return [row && row.dorm_id === parameters[1] ? [row] : [], []];
    }
  };
}

test("student chat messages notify managers and the assigned technician once", () => {
  const recipients = messageRecipientIds(
    { id: 3, role: "student" },
    { student_id: 3, technician_id: 8 },
    [1, 1, 3]
  );
  assert.deepEqual(recipients, [1, 8]);
});

test("staff chat messages notify only the student", () => {
  assert.deepEqual(
    messageRecipientIds(
      { id: 8, role: "technician" },
      { student_id: 3, technician_id: 8 },
      [1]
    ),
    [3]
  );
});

test("chat access blocks students who do not own the request", async () => {
  await assert.rejects(
    getAccessibleRequest(
      requestExecutor({ id: 12, dorm_id: 1, student_id: 3, technician_id: 8 }),
      12,
      { id: 4, role: "student", dormId: 1 }
    ),
    (error) => error.statusCode === 403 && error.code === "FORBIDDEN"
  );
});

test("chat access blocks technicians not assigned to the request", async () => {
  await assert.rejects(
    getAccessibleRequest(
      requestExecutor({ id: 12, dorm_id: 1, student_id: 3, technician_id: 8 }),
      12,
      { id: 9, role: "technician", dormId: 1 }
    ),
    (error) => error.statusCode === 403 && error.code === "FORBIDDEN"
  );
});

test("chat access hides requests belonging to another dorm", async () => {
  await assert.rejects(
    getAccessibleRequest(
      requestExecutor({ id: 12, dorm_id: 1, student_id: 3, technician_id: 8 }),
      12,
      { id: 4, role: "student", dormId: 2 }
    ),
    (error) => error.statusCode === 404 && error.code === "NOT_FOUND"
  );
});
