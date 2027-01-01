const jwt = require("jsonwebtoken");
const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");

const tenantRoles = new Set(["student", "manager", "technician"]);

async function authenticate(req, res, next) {
  if (
    (req.method === "GET" && (req.path === "/plans" || /^\/plans\/[a-z0-9_-]{1,30}\/khqr$/.test(req.path)))
    || (req.method === "POST" && req.path === "/contact")
    || (req.method === "POST" && req.path === "/signup")
    || (/^\/signup\/payments\/[1-9]\d{0,17}\/(?:khqr|receipt)$/.test(req.path)
      && ["GET", "POST"].includes(req.method))
    || (req.method === "POST" && req.path === "/auth/verify-email")
    || (req.method === "POST" && req.path === "/auth/resend-verification")
    || (req.method === "POST" && req.path === "/auth/login")
    || (req.method === "POST" && req.path === "/auth/platform-login")
    || (req.method === "GET" && req.path === "/auth/config")
    || (req.method === "GET" && /^\/dorms\/[^/]+\/branding(?:\/(?:logo|background))?$/.test(req.path))
  ) {
    return next();
  }

  const authorization = req.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return next(new AppError(401, "UNAUTHORIZED", "Please log in to continue."));
  }

  const token = authorization.slice("Bearer ".length).trim();
  if (!token) {
    return next(new AppError(401, "UNAUTHORIZED", "Please log in to continue."));
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return next(new AppError(401, "UNAUTHORIZED", "Your session is invalid or has expired. Please log in again."));
  }

  const id = Number(payload.sub);
  if (!Number.isSafeInteger(id) || id < 1) {
    return next(new AppError(401, "UNAUTHORIZED", "Your session is invalid. Please log in again."));
  }

  try {
    if (payload.role === "platform_admin" && payload.actorType === "platform_admin") {
      const [adminRows] = await db.execute(
        `SELECT id, name, email
         FROM platform_admins
         WHERE id = ? AND is_active = 1
         LIMIT 1`,
        [id]
      );
      const admin = adminRows[0];
      if (!admin) {
        return next(new AppError(401, "UNAUTHORIZED", "Your account is no longer available. Please log in again."));
      }
      req.user = {
        id,
        name: admin.name,
        email: admin.email,
        role: "platform_admin",
        dormId: null,
        dormSlug: null,
        mustChangePassword: false
      };
      return next();
    }
    if (!tenantRoles.has(payload.role) || payload.actorType) {
      return next(new AppError(401, "UNAUTHORIZED", "Your session is invalid. Please log in again."));
    }

    const [rows] = await db.execute(
      `SELECT users.name, users.role, users.dorm_id, users.is_active,
              users.must_change_password, dorms.slug AS dorm_slug
       FROM users
       JOIN dorms ON dorms.id = users.dorm_id AND dorms.status = 'active'
       WHERE users.id = ? LIMIT 1`,
      [id]
    );
    const user = rows[0];
    if (!user || !user.is_active || !tenantRoles.has(user.role)) {
      return next(new AppError(401, "UNAUTHORIZED", "Your account is no longer available. Please log in again."));
    }
    req.user = {
      id,
      name: user.name,
      role: user.role,
      dormId: user.dorm_id,
      dormSlug: user.dorm_slug,
      mustChangePassword: Boolean(user.must_change_password)
    };
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = authenticate;
