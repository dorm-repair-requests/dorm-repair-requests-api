const assert = require("node:assert/strict");
const { test } = require("node:test");
const { assertCostReportAllowsCompletion } = require("../src/services/costReportWorkflow");

test("requires a submitted cost report before completion", () => {
  assert.throws(
    () => assertCostReportAllowsCompletion(undefined),
    (error) => error.statusCode === 409 && error.code === "COST_REPORT_REQUIRED"
  );
  assert.doesNotThrow(() => assertCostReportAllowsCompletion({ decision: null }));
  assert.doesNotThrow(() => assertCostReportAllowsCompletion({ decision: "approved" }));
});

test("requires a correction when the latest cost report was returned", () => {
  assert.throws(
    () => assertCostReportAllowsCompletion({ decision: "changes_requested" }),
    (error) => error.statusCode === 409 && error.code === "COST_REPORT_REQUIRED"
  );
});
