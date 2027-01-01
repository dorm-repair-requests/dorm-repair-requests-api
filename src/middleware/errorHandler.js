const AppError = require("../utils/AppError");

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
    return res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.type === "entity.parse.failed"
        ? "Request body must be valid JSON."
        : "Request body is too large.",
      fields: {}
    });
  }

  if (error instanceof AppError) {
    const response = {
      error: error.code,
      message: error.message
    };
    if (error.fields) {
      response.fields = error.fields;
    }
    return res.status(error.statusCode).json(response);
  }

  console.error("Unhandled API error:", error);
  return res.status(500).json({
    error: "SERVER_ERROR",
    message: "Something went wrong. Please try again."
  });
}

module.exports = errorHandler;
