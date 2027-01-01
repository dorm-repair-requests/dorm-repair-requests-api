const express = require("express");
const { body } = require("express-validator");
const brandingController = require("../controllers/brandingController");
const requireRole = require("../middleware/requireRole");
const { uploadBranding } = require("../middleware/uploadBranding");
const validate = require("../middleware/validate");

const router = express.Router();

router.get("/", requireRole("manager"), brandingController.getBranding);
router.put(
  "/",
  requireRole("manager"),
  uploadBranding,
  [
    body("brandName").isString().withMessage("Brand name is required.")
      .bail().trim().notEmpty().withMessage("Brand name is required.")
      .bail().isLength({ max: 100 }).withMessage("Brand name cannot exceed 100 characters."),
    body("primaryColor").optional({ checkFalsy: true })
      .matches(/^#[0-9A-Fa-f]{6}$/)
      .withMessage("Choose a valid six-digit hex color."),
    body("removeLogo").optional().isBoolean()
      .withMessage("Choose whether to remove the logo.")
      .bail().toBoolean()
  ],
  validate,
  brandingController.updateBranding
);
router.delete("/logo", requireRole("manager"), brandingController.deleteBrandingLogo);

module.exports = router;
