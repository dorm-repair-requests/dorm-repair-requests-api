const AppError = require("../utils/AppError");

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, "FORBIDDEN", "You do not have permission to do this."));
    }
    return next();
  };
}

module.exports = requireRole;
