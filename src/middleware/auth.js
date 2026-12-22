const jwt = require("jsonwebtoken");
const {
  UnauthorizedError,
  ForbiddenError
} = require("../utils/errors");

function auth(req, res, next) {
  const authorization = req.get("Authorization");

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return next(new UnauthorizedError("Unauthorized."));
  }

  const token = authorization.slice("Bearer ".length).trim();

  if (!token) {
    return next(new UnauthorizedError("Unauthorized."));
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);

    if (!payload.id || !payload.role) {
      return next(new UnauthorizedError("Unauthorized."));
    }

    req.user = {
      id: payload.id,
      role: payload.role
    };

    return next();
  } catch (error) {
    return next(new UnauthorizedError("Unauthorized."));
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError("Forbidden."));
    }

    return next();
  };
}

module.exports = {
  auth,
  requireRole
};
