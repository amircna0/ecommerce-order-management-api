const AppError = require("../lib/AppError");

function errorHandler(err, req, res, next) {
  console.error(err);

  if (err instanceof AppError || err.isOperational) {
    return res.status(err.statusCode).json({
      ok: false,
      error: err.code,
      message: err.message,
      details: err.details || undefined,
    });
  }

  if (err.code === "23505") {
    return res.status(409).json({
      ok: false,
      error: "DuplicateValue",
      message: "A record with this value already exists.",
    });
  }

  if (err.code === "23503") {
    return res.status(400).json({
      ok: false,
      error: "ForeignKeyViolation",
      message: "Referenced record does not exist.",
    });
  }

  return res.status(500).json({
    ok: false,
    error: "InternalServerError",
    message: "Something went wrong.",
  });
}

module.exports = errorHandler;

