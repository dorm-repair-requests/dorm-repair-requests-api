class AppError extends Error {
  constructor(statusCode, error, message, fields) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.error = error;
    if (fields) this.fields = fields;
  }
}

class ValidationError extends AppError {
  constructor(message = "Invalid input.", fields = {}) {
    super(400, "VALIDATION_ERROR", message, fields);
    this.name = "ValidationError";
  }
}

class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized.") {
    super(401, "UNAUTHORIZED", message);
    this.name = "UnauthorizedError";
  }
}

class ForbiddenError extends AppError {
  constructor(message = "Forbidden.") {
    super(403, "FORBIDDEN", message);
    this.name = "ForbiddenError";
  }
}

class NotFoundError extends AppError {
  constructor(message = "Not found.") {
    super(404, "NOT_FOUND", message);
    this.name = "NotFoundError";
  }
}

class ConflictError extends AppError {
  constructor(message = "Invalid transition.", error = "INVALID_TRANSITION") {
    super(409, error, message);
    this.name = "ConflictError";
  }
}

function validateFields(value, rules, message = "Invalid input.") {
  const fields = {};

  for (const [field, rule] of Object.entries(rules)) {
    const fieldValue = value && value[field];
    const result = rule(fieldValue);
    if (result) fields[field] = result;
  }

  if (Object.keys(fields).length > 0) {
    throw new ValidationError(message, fields);
  }

  return value;
}

module.exports = {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  validateFields
};
