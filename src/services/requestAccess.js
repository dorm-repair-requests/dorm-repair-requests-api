const AppError = require("../utils/AppError");

async function getAccessibleRequest(executor, requestId, user, lock = false) {
  const [rows] = await executor.execute(
    `SELECT id, student_id, technician_id, deleted_at
     FROM requests
     WHERE id = ? AND dorm_id = ?
     LIMIT 1${lock ? " FOR UPDATE" : ""}`,
    [requestId, user.dormId]
  );
  const request = rows[0];

  if (!request || request.deleted_at) {
    throw new AppError(404, "NOT_FOUND", "Request not found.");
  }
  if (user.role === "student" && Number(request.student_id) !== Number(user.id)) {
    throw new AppError(403, "FORBIDDEN", "You cannot access this request.");
  }
  if (user.role === "technician" && Number(request.technician_id) !== Number(user.id)) {
    throw new AppError(403, "FORBIDDEN", "You can access only requests assigned to you.");
  }

  return request;
}

module.exports = getAccessibleRequest;
