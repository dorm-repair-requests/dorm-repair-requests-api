const express = require("express");
const pool = require("../config/db");
const { auth, requireRole } = require("../middleware/auth");
const { ValidationError } = require("../utils/errors");

const router = express.Router();

router.get("/", auth, requireRole("manager"), async (req, res, next) => {
  try {
    if (req.query.role !== "technician") {
      throw new ValidationError(
        "Invalid role.",
        { role: "Must be technician" }
      );
    }

    const [rows] = await pool.execute(
      `SELECT id, name, role
       FROM users
       WHERE role = 'technician'
       ORDER BY name ASC, id ASC`
    );

    res.json({ data: rows });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
