const express = require("express");
const { param, query } = require("express-validator");
const plansController = require("../controllers/plansController");
const validate = require("../middleware/validate");

const router = express.Router();

router.get("/", plansController.listPlans);

router.get(
  "/:code/khqr",
  [
    param("code").isIn(["starter", "pro", "business"])
      .withMessage("Choose an available paid plan."),
    query("months").optional().isInt({ min: 1, max: 24 })
      .withMessage("Choose 1, 12, or 24 months.")
      .bail().toInt()
  ],
  validate,
  plansController.getPlanKhqr
);

module.exports = router;
