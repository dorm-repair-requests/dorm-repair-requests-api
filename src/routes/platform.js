const express = require("express");
const { body, param, query } = require("express-validator");
const billingController = require("../controllers/billingController");
const platformController = require("../controllers/platformController");
const platformReportsController = require("../controllers/platformReportsController");
const planManagementController = require("../controllers/planManagementController");
const requireRole = require("../middleware/requireRole");
const validate = require("../middleware/validate");

const router = express.Router();
const reportTypes = ["revenue_payments", "dorm_subscription", "plan_usage"];

function isReportDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function reportDateValidators() {
  return [
    query("from").optional().custom(isReportDate)
      .withMessage("Use a valid start date in YYYY-MM-DD format."),
    query("to").optional().custom(isReportDate)
      .withMessage("Use a valid end date in YYYY-MM-DD format.")
  ];
}

router.get("/plans", requireRole("platform_admin"), planManagementController.listManagedPlans);

router.patch(
  "/plans/:id",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,9}$/).withMessage("Choose a valid plan."),
    body("name").isString().withMessage("Plan name is required.")
      .bail().trim().notEmpty().withMessage("Plan name is required.")
      .bail().isLength({ max: 60 }).withMessage("Plan name cannot exceed 60 characters."),
    body("maxStudents").isInt({ min: 0, max: 1000000 }).withMessage("Choose a valid student limit.")
      .bail().toInt(),
    body("maxTechnicians").isInt({ min: 0, max: 100000 }).withMessage("Choose a valid technician limit.")
      .bail().toInt(),
    body("trialDays").isInt({ min: 0, max: 365 }).withMessage("Choose a valid trial length.")
      .bail().toInt(),
    body("active").isBoolean().withMessage("Choose whether the plan is active.").bail().toBoolean(),
    body("features").isObject().withMessage("Choose the plan features."),
    body("features.branding").isBoolean().withMessage("Choose whether branding is included."),
    body("features.customPrimaryColor").isBoolean().withMessage("Choose whether custom colors are included."),
    body("features.costReports").isBoolean().withMessage("Choose whether cost reports are included."),
    body("features.exportCsv").isBoolean().withMessage("Choose whether CSV export is included."),
    body("features.hidePoweredBy").isBoolean().withMessage("Choose whether powered-by hiding is included."),
    body("prices").isArray({ min: 1, max: 3 }).withMessage("Provide 1, 12, and 24 month prices."),
    body("prices.*.months").isInt({ min: 1, max: 24 }).withMessage("Choose a valid billing period."),
    body("prices.*.priceUsd").isFloat({ min: 0, max: 10000000 }).withMessage("Choose a valid price.")
      .bail().toFloat(),
    body("prices.*.active").isBoolean().withMessage("Choose whether this price is active.")
  ],
  validate,
  planManagementController.updateManagedPlan
);

router.get("/dashboard", requireRole("platform_admin"), platformController.getDashboard);

router.get(
  "/reports/export.csv",
  requireRole("platform_admin"),
  [
    query("report").isIn(reportTypes).withMessage("Choose a supported report to export."),
    ...reportDateValidators()
  ],
  validate,
  platformReportsController.exportPlatformReport
);

router.get(
  "/reports",
  requireRole("platform_admin"),
  reportDateValidators(),
  validate,
  platformReportsController.getPlatformReports
);

router.get(
  "/dorms",
  requireRole("platform_admin"),
  [
    query("status").optional().isIn(["active", "suspended", "archived"])
      .withMessage("Choose a valid dorm status.")
  ],
  validate,
  platformController.listDorms
);

router.post(
  "/dorms",
  requireRole("platform_admin"),
  [
    body("dormName").isString().withMessage("Enter the dorm name.")
      .bail().trim().notEmpty().withMessage("Enter the dorm name.")
      .bail().isLength({ max: 100 }).withMessage("Dorm name cannot exceed 100 characters."),
    body("managerName").isString().withMessage("Enter the manager name.")
      .bail().trim().notEmpty().withMessage("Enter the manager name.")
      .bail().isLength({ max: 100 }).withMessage("Manager name cannot exceed 100 characters."),
    body("managerLogin").isString().withMessage("Enter a manager login name.")
      .bail().trim().matches(/^[A-Za-z0-9._-]{3,50}$/)
      .withMessage("Login name must be 3 to 50 letters, numbers, dots, underscores, or hyphens."),
    body("managerEmail").isString().withMessage("Enter the manager email address.")
      .bail().trim().isEmail().withMessage("Enter a valid manager email address.")
      .bail().normalizeEmail({ gmail_remove_dots: false }).isLength({ max: 254 })
      .withMessage("Email address cannot exceed 254 characters."),
    body("managerPassword").isString().withMessage("Choose an initial manager password.")
      .bail().isLength({ min: 12, max: 72 })
      .withMessage("Password must be between 12 and 72 characters.")
      .bail().custom((value) => Buffer.byteLength(value, "utf8") <= 72)
      .withMessage("Password must be 72 bytes or fewer."),
    body("planCode").isString().withMessage("Choose a plan.")
      .bail().trim().matches(/^[a-z0-9_-]{1,30}$/)
      .withMessage("Choose a valid plan."),
    body("months").isInt().withMessage("Choose a subscription term.")
      .bail().toInt().isIn([1, 12, 24]).withMessage("Choose 1, 12, or 24 months.")
  ],
  validate,
  platformController.createDorm
);

router.patch(
  "/dorms/:id/status",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,9}$/).withMessage("Choose a valid dorm."),
    body("status").isIn(["active", "suspended"])
      .withMessage("Choose active or suspended.")
  ],
  validate,
  platformController.setDormStatus
);

router.patch(
  "/dorms/:id/archive",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,9}$/).withMessage("Choose a valid dorm."),
    body("archived").isBoolean().withMessage("Choose whether to archive this dorm.")
      .bail().toBoolean()
  ],
  validate,
  platformController.setDormArchived
);

router.patch(
  "/dorms/:id/subscription",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,9}$/).withMessage("Choose a valid dorm."),
    body("status").isIn(["active", "suspended"])
      .withMessage("Choose active or suspended.")
  ],
  validate,
  platformController.setSubscriptionStatus
);

router.delete(
  "/dorms/:id",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,9}$/).withMessage("Choose a valid dorm.")
  ],
  validate,
  platformController.deleteDorm
);

router.get(
  "/payments",
  requireRole("platform_admin"),
  [
    query("status").optional().isIn(["pending_review", "approved", "rejected"])
      .withMessage("Choose a valid payment status.")
  ],
  validate,
  billingController.listPlatformPayments
);

router.get(
  "/payments/:id/receipt",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment.")
  ],
  validate,
  billingController.sendPaymentReceipt
);

router.patch(
  "/payments/:id",
  requireRole("platform_admin"),
  [
    param("id").matches(/^[1-9]\d{0,17}$/).withMessage("Choose a valid payment."),
    body("status").isIn(["approved", "rejected"])
      .withMessage("Choose approved or rejected."),
    body("rejectReason")
      .if((value, { req }) => req.body.status === "rejected")
      .isString().withMessage("Give a reason for rejecting this receipt.")
      .bail().trim().notEmpty().withMessage("Give a reason for rejecting this receipt.")
      .bail().isLength({ max: 500 }).withMessage("The reason cannot exceed 500 characters.")
  ],
  validate,
  billingController.reviewPayment
);

module.exports = router;
