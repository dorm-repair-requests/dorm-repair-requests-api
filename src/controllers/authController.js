const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");
const { getProblemCategories, getSystemSettings } = require("../services/systemSettings");
const { findActiveDormBySlug } = require("../services/dorms");
const { getDormBranding } = require("../services/dormBranding");

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    role: user.role,
    dormSlug: user.dorm_slug,
    roomNumber: user.room_number,
    phoneNumber: user.phone_number || null,
    active: user.is_active === undefined ? true : Boolean(user.is_active),
    mustChangePassword: Boolean(user.must_change_password),
    profilePhotoUrl: user.profile_photo_file ? "/api/users/me/photo" : null
  };
}

function createToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn, algorithm: "HS256" }
  );
}

async function login(req, res, next) {
  try {
    const { login: loginName, password, dormSlug } = req.body;
    const [rows] = await db.execute(
      `SELECT users.id, users.name, users.login, users.password_hash, users.role,
              users.room_number, users.phone_number, users.is_active,
              users.must_change_password, users.profile_photo_file,
              users.dorm_id, dorms.slug AS dorm_slug
       FROM users
       JOIN dorms ON dorms.id = users.dorm_id
       WHERE (users.login = ? OR LOWER(users.email) = LOWER(?))
         AND dorms.slug = ? AND dorms.status = 'active'
         AND (users.email IS NULL OR users.email_verified_at IS NOT NULL)
       LIMIT 1`,
      [loginName, loginName, dormSlug]
    );
    const user = rows[0];
    const passwordMatches = user && user.is_active
      ? await bcrypt.compare(password, user.password_hash)
      : false;

    if (!passwordMatches) {
      return next(new AppError(401, "UNAUTHORIZED", "Login name or password is incorrect."));
    }

    const [systemSettings, problemCategories] = await Promise.all([
      getSystemSettings(user.dorm_id),
      getProblemCategories(user.dorm_id)
    ]);
    return res.status(200).json({
      token: createToken(user),
      user: publicUser(user),
      systemSettings,
      problemCategories
    });
  } catch (error) {
    return next(error);
  }
}

async function platformLogin(req, res, next) {
  try {
    const email = req.body.email.trim().toLowerCase();
    const [rows] = await db.execute(
      `SELECT id, name, email, password_hash
       FROM platform_admins
       WHERE email = ? AND is_active = 1
       LIMIT 1`,
      [email]
    );
    const admin = rows[0];
    let passwordMatches = false;
    if (admin) {
      passwordMatches = await bcrypt.compare(req.body.password, admin.password_hash);
    } else {
      await bcrypt.hash(req.body.password, 12);
    }

    if (!passwordMatches) {
      return next(new AppError(401, "UNAUTHORIZED", "Email or password is incorrect."));
    }

    const token = jwt.sign(
      {
        sub: String(admin.id),
        role: "platform_admin",
        actorType: "platform_admin"
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn, algorithm: "HS256" }
    );
    return res.json({
      token,
      user: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: "platform_admin"
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function me(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT users.id, users.name, users.role, users.room_number, users.phone_number,
              users.is_active, users.must_change_password, users.profile_photo_file,
              users.dorm_id, dorms.slug AS dorm_slug
       FROM users
       JOIN dorms ON dorms.id = users.dorm_id
       WHERE users.id = ? AND users.dorm_id = ? LIMIT 1`,
      [req.user.id, req.user.dormId]
    );
    if (!rows[0]) {
      return next(new AppError(401, "UNAUTHORIZED", "Your account is no longer available. Please log in again."));
    }
    const [systemSettings, problemCategories] = await Promise.all([
      getSystemSettings(rows[0].dorm_id),
      getProblemCategories(rows[0].dorm_id)
    ]);
    return res.status(200).json({
      ...publicUser(rows[0]),
      systemSettings,
      problemCategories
    });
  } catch (error) {
    return next(error);
  }
}

async function publicConfig(req, res, next) {
  try {
    const dorm = await findActiveDormBySlug(req.query.dorm);
    if (!dorm) {
      return next(new AppError(404, "NOT_FOUND", "Dorm not found."));
    }
    const [systemSettings, problemCategories] = await Promise.all([
      getSystemSettings(dorm.id),
      getProblemCategories(dorm.id, db, false)
    ]);
    const branding = await getDormBranding(dorm.id, dorm.slug, systemSettings.dormName);
    return res.json({ systemSettings, problemCategories, branding });
  } catch (error) {
    return next(error);
  }
}

async function changePassword(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT users.id, users.name, users.role, users.room_number, users.phone_number,
              users.password_hash, users.is_active, users.profile_photo_file,
              users.dorm_id, dorms.slug AS dorm_slug
       FROM users
       JOIN dorms ON dorms.id = users.dorm_id
       WHERE users.id = ? AND users.dorm_id = ? LIMIT 1`,
      [req.user.id, req.user.dormId]
    );
    const user = rows[0];
    if (!user || !user.is_active) {
      return next(new AppError(401, "UNAUTHORIZED", "Your account is no longer available. Please log in again."));
    }

    const currentPasswordMatches = await bcrypt.compare(
      req.body.currentPassword,
      user.password_hash
    );
    if (!currentPasswordMatches) {
      return next(new AppError(400, "VALIDATION_ERROR", "Current password is incorrect.", {
        currentPassword: "Current password is incorrect."
      }));
    }
    if (await bcrypt.compare(req.body.newPassword, user.password_hash)) {
      return next(new AppError(400, "VALIDATION_ERROR", "Choose a new password.", {
        newPassword: "Choose a new password."
      }));
    }

    const passwordHash = await bcrypt.hash(req.body.newPassword, 10);
    await db.execute(
      "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ? AND dorm_id = ?",
      [passwordHash, user.id, req.user.dormId]
    );
    user.must_change_password = 0;
    return res.json({ token: createToken(user), user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  changePassword,
  login,
  me,
  platformLogin,
  publicConfig
};
