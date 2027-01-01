const AppError = require("../utils/AppError");
const { statusIsWithinLimit } = require("./systemSettings");

const nextStatuses = new Map([
  ["Assigned", "In progress"],
  ["In progress", "Done"]
]);

function nextRequestStatus(currentStatus) {
  const nextStatus = nextStatuses.get(currentStatus);
  if (!nextStatus) {
    throw new AppError(
      409,
      "INVALID_TRANSITION",
      `A request cannot move from ${currentStatus} to the requested status.`
    );
  }
  return nextStatus;
}

function assertRequestEditable(status, editUntil = "In progress") {
  if (!statusIsWithinLimit(status, editUntil)) {
    throw new AppError(
      409,
      "REQUEST_NOT_EDITABLE",
      status === "Done"
        ? "Completed requests cannot be edited."
        : "Requests can no longer be edited at this status."
    );
  }
}

function assertRequestDeletable(status, deleteUntil = "Submitted") {
  if (!statusIsWithinLimit(status, deleteUntil)) {
    throw new AppError(
      409,
      "REQUEST_NOT_DELETABLE",
      "This request can no longer be deleted."
    );
  }
}

function toMysqlUtc(value) {
  return new Date(value).toISOString().slice(0, 19).replace("T", " ");
}

module.exports = {
  assertRequestDeletable,
  assertRequestEditable,
  nextRequestStatus,
  toMysqlUtc
};
