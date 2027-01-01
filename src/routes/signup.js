const express = require("express");
const { body, param } = require("express-validator");
const billingController = require("../controllers/billingController");
const signupController = require("../controllers/signupController");
const { uploadSignupPaymentReceipt } = require("../middleware/uploadPaymentReceipt");
const requireSignupPaymentToken = require("../middleware/signupPaymentToken");
const validate = require("../middleware/validate");
const {
  emailVerificationRateLimiter,
  signupPaymentRateLimiter,
  signupRateLimiter
} = require("../middleware/rateLimiters");

const router = express.Router();

router.get(
  "/payments/:id/khqr",
  param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment."),
  validate,
  requireSignupPaymentToken,
  billingController.getPaymentKhqr
);

router.post(
  "/payments/:id/receipt",
  signupPaymentRateLimiter,
  param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment."),
  validate,
  requireSignupPaymentToken,
  uploadSignupPaymentReceipt,
  billingController.submitReceipt
);

router.post(
  "/",
  signupRateLimiter,
  [
    body("managerName").isString().withMessage("Enter your name.")
      .bail().trim().notEmpty().withMessage("Enter your name.")
      .bail().isLength({ max: 100 }).withMessage("Name cannot exceed 100 characters."),
    body("loginName").isString().withMessage("Choose a login name.")
      .bail().trim().matches(/^[A-Za-z0-9._-]{3,50}$/)
      .withMessage("Login name must be 3 to 50 letters, numbers, dots, underscores, or hyphens."),
    body("email").trim().isEmail().withMessage("Enter a valid email address.")
      .bail().normalizeEmail({ gmail_remove_dots: false }).isLength({ max: 254 })
      .withMessage("Email address cannot exceed 254 characters."),
    body("password").isString().withMessage("Choose a password.")
      .bail().isLength({ min: 12, max: 72 })
      .withMessage("Password must be between 12 and 72 characters.")
      .bail().custom((value) => Buffer.byteLength(value, "utf8") <= 72)
      .withMessage("Password must be 72 bytes or fewer."),
    body("dormName").isString().withMessage("Enter your dorm name.")
      .bail().trim().notEmpty().withMessage("Enter your dorm name.")
      .bail().isLength({ max: 100 }).withMessage("Dorm name cannot exceed 100 characters."),
    body("months").optional({ nullable: true }).isInt({ min: 1, max: 24 })
      .withMessage("Choose 1, 12, or 24 months.")
      .bail().toInt(),
    body("planCode").isString().withMessage("Choose a plan.")
      .bail().trim().notEmpty().withMessage("Choose a plan.")
  ],
  validate,
  signupController.signup
);

module.exports = router;
