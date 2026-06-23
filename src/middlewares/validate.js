const AppError = require("../lib/AppError");

function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse({
      body: req.body,
      params: req.params,
      query: req.query,
    });

    if (!result.success) {
      const issues = result.error.issues || [];

      return next(
        new AppError(
          "Validation failed",
          400,
          "ValidationError",
          issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          }))
        )
      );
    }

    req.validated = result.data;
    next();
  };
}

module.exports = validate;