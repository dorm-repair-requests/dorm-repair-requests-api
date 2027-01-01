const express = require("express");
const { param } = require("express-validator");
const dormsController = require("../controllers/dormsController");
const brandingController = require("../controllers/brandingController");
const validate = require("../middleware/validate");

const router = express.Router();

router.get(
  "/:slug/branding/:asset",
  [
    param("slug").isString().withMessage("Choose a valid dorm.")
      .bail().matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .withMessage("Choose a valid dorm."),
    param("asset").isIn(["logo", "background"]).withMessage("Choose a valid brand image.")
  ],
  validate,
  brandingController.sendBrandingImage
);

router.get(
  "/:slug/branding",
  [
    param("slug").isString().withMessage("Choose a valid dorm.")
      .bail().matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .withMessage("Choose a valid dorm.")
  ],
  validate,
  dormsController.getPublicBranding
);

module.exports = router;
