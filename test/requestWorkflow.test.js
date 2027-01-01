const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  assertRequestDeletable,
  assertRequestEditable,
  nextRequestStatus,
  toMysqlUtc
} = require("../src/services/requestWorkflow");
const { statusIsWithinLimit } = require("../src/services/systemSettings");

test("allows only the next staff-managed request status", () => {
  assert.equal(nextRequestStatus("Assigned"), "In progress");
  assert.equal(nextRequestStatus("In progress"), "Done");
});

test("rejects initial, repeated, and completed status transitions", () => {
  for (const status of ["Submitted", "Done", "Unknown"]) {
    assert.throws(
      () => nextRequestStatus(status),
      (error) => error.statusCode === 409 && error.code === "INVALID_TRANSITION"
    );
  }
});

test("allows editing until a request is completed", () => {
  for (const status of ["Submitted", "Assigned", "In progress"]) {
    assert.doesNotThrow(() => assertRequestEditable(status));
  }
  assert.throws(
    () => assertRequestEditable("Done"),
    (error) => error.statusCode === 409 && error.code === "REQUEST_NOT_EDITABLE"
  );
});

test("honors configurable student request status limits", () => {
  assert.equal(statusIsWithinLimit("Submitted", "Submitted"), true);
  assert.equal(statusIsWithinLimit("Assigned", "Submitted"), false);
  assert.equal(statusIsWithinLimit("Done", "Never"), false);
  assert.equal(statusIsWithinLimit("Unknown", "Done"), false);
  assert.throws(
    () => assertRequestEditable("Submitted", "Never"),
    (error) => error.code === "REQUEST_NOT_EDITABLE"
  );
  assert.doesNotThrow(() => assertRequestEditable("Assigned", "Assigned"));
});

test("allows deletion only before a request is assigned", () => {
  assert.doesNotThrow(() => assertRequestDeletable("Submitted"));
  for (const status of ["Assigned", "In progress", "Done"]) {
    assert.throws(
      () => assertRequestDeletable(status),
      (error) => error.statusCode === 409 && error.code === "REQUEST_NOT_DELETABLE"
    );
  }
});

test("formats assignment time as UTC for MySQL", () => {
  assert.equal(toMysqlUtc("2026-12-29T10:00:00.000Z"), "2026-12-29 10:00:00");
  assert.equal(toMysqlUtc("2026-12-29T12:00:00+02:00"), "2026-12-29 10:00:00");
});
