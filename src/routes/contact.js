const express = require("express");
const { body } = require("express-validator");
const contactController = require("../controllers/contactController");
const { contactRateLimiter } = require("../middleware/rateLimiters");
const validate = require("../middleware/validate");

const router = express.Router();

router.post(
  "/",
  contactRateLimiter,
  [
    body("name").isString().withMessage("Enter your name.")
      .bail().trim().isLength({ min: 2, max: 100 })
      .withMessage("Name must be between 2 and 100 characters."),
    body("email").isString().withMessage("Enter your email address.")
      .bail().trim().isEmail().withMessage("Enter a valid email address.")
      .bail().normalizeEmail({ gmail_remove_dots: false })
      .isLength({ max: 254 }).withMessage("Email address cannot exceed 254 characters."),
    body("subject").isString().withMessage("Enter a subject.")
      .bail().trim().isLength({ min: 3, max: 150 })
      .withMessage("Subject must be between 3 and 150 characters."),
    body("message").isString().withMessage("Enter a message.")
      .bail().trim().isLength({ min: 10, max: 5000 })
      .withMessage("Message must be between 10 and 5000 characters.")
  ],
  validate,
  contactController.submitContactMessage
);

module.exports = router;
