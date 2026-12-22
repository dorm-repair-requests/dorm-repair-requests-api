const { AppError } = require("../utils/errors");

function errorHandler(error, req, res, next) {
  void next;

  if (error && error.name === "MulterError" && error.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Photo exceeds the upload size limit.",
      fields: { photo: "Maximum upload size exceeded" }
    });
  }

  if (error && error.name === "MulterError") {
    return res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Invalid photo upload.",
      fields: { photo: "Invalid upload" }
    });
  }

  const appError = error instanceof AppError
    ? error
    : null;

  if (!appError) {
    console.error(error);
  }

  const statusCode = appError ? appError.statusCode : 500;
  const body = appError
    ? {
        error: appError.error,
        message: appError.message
      }
    : {
        error: "SERVER_ERROR",
        message: "Unexpected server error."
      };

  if (appError && appError.fields) {
    body.fields = appError.fields;
  }

  res.status(statusCode).json(body);
}

module.exports = errorHandler;
