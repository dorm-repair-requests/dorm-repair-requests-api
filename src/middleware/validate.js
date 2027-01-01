const { validationResult } = require("express-validator");
const AppError = require("../utils/AppError");

function validate(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) {
    return next();
  }

  const fields = {};
  for (const error of errors.array()) {
    if (error.path && !fields[error.path]) {
      fields[error.path] = error.msg;
    }
  }

  return next(new AppError(400, "VALIDATION_ERROR", "Please check the highlighted fields.", fields));
}

module.exports = validate;
