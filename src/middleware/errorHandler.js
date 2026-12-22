const { AppError } = require("../utils/errors");

function errorHandler(error, req, res, next) {
  void next;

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
