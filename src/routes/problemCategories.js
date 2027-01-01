const express = require("express");
const { body, param } = require("express-validator");
const categoriesController = require("../controllers/problemCategoriesController");
const requireRole = require("../middleware/requireRole");
const validate = require("../middleware/validate");

const router = express.Router();

const categoryRules = [
  body("labelEn").isString().withMessage("English category name is required.")
    .bail().trim().notEmpty().withMessage("English category name is required.")
    .bail().isLength({ max: 80 }).withMessage("English category name cannot exceed 80 characters."),
  body("labelKm").isString().withMessage("Khmer category name is required.")
    .bail().trim().notEmpty().withMessage("Khmer category name is required.")
    .bail().isLength({ max: 80 }).withMessage("Khmer category name cannot exceed 80 characters."),
  body("active").isBoolean().withMessage("Choose whether the category is active.")
    .bail().toBoolean()
];

router.get("/", categoriesController.listCategories);

router.post(
  "/",
  requireRole("manager"),
  categoryRules,
  validate,
  categoriesController.createCategory
);

router.patch(
  "/:key",
  requireRole("manager"),
  [
    param("key").matches(/^[a-z0-9_-]{1,50}$/)
      .withMessage("Category key is not valid."),
    ...categoryRules
  ],
  validate,
  categoriesController.updateCategory
);

module.exports = router;
