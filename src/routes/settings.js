const express = require("express");
const { body } = require("express-validator");
const config = require("../config/env");
const settingsController = require("../controllers/settingsController");
const requireRole = require("../middleware/requireRole");
const validate = require("../middleware/validate");

const router = express.Router();
const requestStatuses = ["Never", "Submitted", "Assigned", "In progress", "Done"];

router.get("/", settingsController.getSettings);

router.put(
  "/",
  requireRole("manager"),
  [
    body("dormName").isString().withMessage("Dorm name is required.")
      .bail().trim().notEmpty().withMessage("Dorm name is required.")
      .bail().isLength({ max: 100 }).withMessage("Dorm name cannot exceed 100 characters."),
    body("contactEmail").isString().withMessage("Contact email must be text.")
      .bail().trim().isLength({ max: 254 }).withMessage("Contact email cannot exceed 254 characters.")
      .bail().custom((value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      .withMessage("Enter a valid contact email."),
    body("contactPhone").isString().withMessage("Contact phone must be text.")
      .bail().trim().isLength({ max: 30 }).withMessage("Contact phone cannot exceed 30 characters."),
    body("defaultLanguage").isIn(["en", "km"]).withMessage("Choose English or Khmer."),
    body("studentEditUntil").isIn(requestStatuses)
      .withMessage("Choose a valid request editing limit."),
    body("studentDeleteUntil").isIn(requestStatuses)
      .withMessage("Choose a valid request deletion limit."),
    body("notificationsEnabled").isBoolean().withMessage("Choose whether notifications are enabled.")
      .bail().toBoolean(),
    body("photoMaxCount").isInt({ min: 1, max: 5 })
      .withMessage("Photo count must be between 1 and 5.").bail().toInt(),
    body("photoMaxSizeMb").isInt({ min: 1, max: Math.min(5, config.maxUploadMb) })
      .withMessage(`Photo size must be between 1 and ${Math.min(5, config.maxUploadMb)} MB.`).bail().toInt()
  ],
  validate,
  settingsController.updateSettings
);

module.exports = router;
