const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");
const {
  ValidationError,
  UnauthorizedError
} = require("../utils/errors");
const { auth } = require("../middleware/auth");

const router = express.Router();

router.post("/login", async (req, res, next) => {
  try {
    const login = typeof req.body.login === "string" ? req.body.login.trim() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const fields = {};

    if (!login) fields.login = "Required";
    if (!password) fields.password = "Required";

    if (Object.keys(fields).length > 0) {
      throw new ValidationError("Login and password are required.", fields);
    }

    const [rows] = await pool.execute(
      `SELECT id, name, login, password_hash, role, room_number
       FROM users
       WHERE login = ?
       LIMIT 1`,
      [login]
    );

    const user = rows[0];
    const passwordMatches = user
      ? await bcrypt.compare(password, user.password_hash)
      : false;

    if (!user || !passwordMatches) {
      throw new UnauthorizedError("Invalid login or password.");
    }

    const token = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "8h" }
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        roomNumber: user.room_number
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me", auth, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, name, role, room_number
       FROM users
       WHERE id = ?
       LIMIT 1`,
      [req.user.id]
    );

    const user = rows[0];

    if (!user) {
      throw new UnauthorizedError("Unauthorized.");
    }

    res.json({
      id: user.id,
      name: user.name,
      role: user.role,
      roomNumber: user.room_number
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
