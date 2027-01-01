const AppError = require("../utils/AppError");

function assertCostReportAllowsCompletion(latestReport) {
  if (!latestReport || latestReport.decision === "changes_requested") {
    throw new AppError(
      409,
      "COST_REPORT_REQUIRED",
      "Submit the repair cost report or correct the report before marking this request done."
    );
  }
}

module.exports = { assertCostReportAllowsCompletion };
