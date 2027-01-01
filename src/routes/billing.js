const express = require("express");
const { body, param } = require("express-validator");
const billingController = require("../controllers/billingController");
const requireRole = require("../middleware/requireRole");
const { uploadPaymentReceipt } = require("../middleware/uploadPaymentReceipt");
const validate = require("../middleware/validate");

const router = express.Router();

router.get("/", requireRole("manager"), billingController.getBilling);
router.get("/khqr", requireRole("manager"), billingController.getKhqr);
router.get(
  "/payments/:id/khqr",
  requireRole("manager"),
  [
    param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment.")
  ],
  validate,
  billingController.getPaymentKhqr
);

router.post(
  "/checkout",
  requireRole("manager"),
  [
    body("planCode").isIn(["starter", "pro", "business"])
      .withMessage("Choose an available paid plan."),
    body("months").isInt({ min: 1, max: 24 }).withMessage("Choose 1, 12, or 24 months.")
      .bail().toInt(),
    body("intent").isIn(["new", "renewal", "upgrade", "downgrade"])
      .withMessage("Choose new, renewal, upgrade, or downgrade.")
  ],
  validate,
  billingController.createCheckout
);

router.post(
  "/payments/:id/receipt",
  requireRole("manager"),
  [
    param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment.")
  ],
  validate,
  uploadPaymentReceipt,
  billingController.submitReceipt
);

router.get(
  "/payments/:id/receipt",
  requireRole("manager"),
  [
    param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment.")
  ],
  validate,
  billingController.sendPaymentReceipt
);

router.post("/cancel", requireRole("manager"), billingController.cancelAtPeriodEnd);

module.exports = router;
