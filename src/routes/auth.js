const express = require("express");
const { body, query } = require("express-validator");
const authController = require("../controllers/authController");
const validate = require("../middleware/validate");
const {
  emailVerificationRateLimiter,
  loginRateLimiter,
  platformLoginRateLimiter
} = require("../middleware/rateLimiters");
const signupController = require("../controllers/signupController");

const router = express.Router();

router.post(
  "/login",
  loginRateLimiter,
  [
    body("login")
      .isString().withMessage("Login name is required.")
      .bail()
      .trim()
      .notEmpty().withMessage("Login name is required.")
      .bail().isLength({ max: 254 }).withMessage("Login name cannot exceed 254 characters."),
    body("dormSlug")
      .isString().withMessage("Choose your dorm.")
      .bail()
      .trim()
      .matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .withMessage("Choose a valid dorm."),
    body("password")
      .isString().withMessage("Password is required.")
      .bail()
      .notEmpty().withMessage("Password is required.")
  ],
  validate,
  authController.login
);

router.post(
  "/platform-login",
  platformLoginRateLimiter,
  [
    body("email").isString().withMessage("Email address is required.")
      .bail().trim().isEmail().withMessage("Enter a valid email address.")
      .bail().normalizeEmail({ gmail_remove_dots: false })
      .isLength({ max: 254 }).withMessage("Email address cannot exceed 254 characters."),
    body("password").isString().withMessage("Password is required.")
      .bail().notEmpty().withMessage("Password is required.")
  ],
  validate,
  authController.platformLogin
);

router.post(
  "/verify-email",
  emailVerificationRateLimiter,
  [
    body("token").isString().withMessage("Verification token is required.")
      .bail().matches(/^[a-f0-9]{64}$/)
      .withMessage("Verification token is invalid.")
  ],
  validate,
  signupController.verifyEmail
);

router.post(
  "/resend-verification",
  emailVerificationRateLimiter,
  [
    body("email").trim().isEmail().withMessage("Enter a valid email address.")
      .bail().normalizeEmail({ gmail_remove_dots: false }).isLength({ max: 254 })
      .withMessage("Email address cannot exceed 254 characters.")
  ],
  validate,
  signupController.resendVerification
);

router.get(
  "/config",
  [
    query("dorm").isString().withMessage("Choose your dorm.")
      .bail().trim().matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .withMessage("Choose a valid dorm.")
  ],
  validate,
  authController.publicConfig
);
router.get("/me", authController.me);

router.post(
  "/change-password",
  [
    body("currentPassword").isString().withMessage("Enter your current password.")
      .bail().notEmpty().withMessage("Enter your current password."),
    body("newPassword").isString().withMessage("Choose a new password.")
      .bail().isLength({ min: 12, max: 72 })
      .withMessage("Password must be between 12 and 72 characters.")
      .bail().custom((value) => Buffer.byteLength(value, "utf8") <= 72)
      .withMessage("Password must be 72 bytes or fewer.")
  ],
  validate,
  authController.changePassword
);

module.exports = router;
