const express = require("express");
const { query } = require("express-validator");
const costReportsController = require("../controllers/costReportsController");
const requireRole = require("../middleware/requireRole");
const validate = require("../middleware/validate");

const router = express.Router();

router.get(
  "/monthly",
  requireRole("manager"),
  [
    query("month").matches(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/)
      .withMessage("Choose a valid report month in YYYY-MM format."),
    query("page").optional().isInt({ min: 1, max: 2147483647 })
      .withMessage("Page must be a positive whole number.").toInt(),
    query("limit").optional().isInt({ min: 1, max: 100 })
      .withMessage("Limit must be between 1 and 100.").toInt()
  ],
  validate,
  costReportsController.getMonthlyReport
);

router.get(
  "/pending-cost-reviews",
  requireRole("manager"),
  costReportsController.listPendingCostReviews
);

module.exports = router;
