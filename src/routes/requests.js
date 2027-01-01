const express = require("express");
const { body, param, query } = require("express-validator");
const messagesController = require("../controllers/messagesController");
const requestsController = require("../controllers/requestsController");
const costReportsController = require("../controllers/costReportsController");
const { uploadPhotos } = require("../middleware/uploadPhotos");
const requireRole = require("../middleware/requireRole");
const validate = require("../middleware/validate");

const router = express.Router();
const statuses = ["Submitted", "Assigned", "In progress", "Done"];
const priorities = ["normal", "urgent"];
const categoryKeyPattern = /^[a-z0-9_-]{1,50}$/;

const paginationRules = [
  query("page").optional().isInt({ min: 1, max: 2147483647 })
    .withMessage("Page must be a positive whole number."),
  query("limit").optional().isInt({ min: 1 })
    .withMessage("Limit must be a positive whole number.")
];

const listRules = [
  ...paginationRules,
  query("q").optional().isString().withMessage("Search must be text.")
    .bail().trim().isLength({ max: 100 }).withMessage("Search cannot exceed 100 characters."),
  query("status").optional().isIn(statuses).withMessage("Choose a valid status."),
  query("priority").optional().isIn(priorities).withMessage("Choose a valid priority."),
  query("problemType").optional().matches(categoryKeyPattern)
    .withMessage("Choose a valid problem category.")
];

const requestIdRule = param("id").isInt({ min: 1, max: 4294967295 })
  .withMessage("Request ID must be a positive whole number.").toInt();
const costReportRules = [
  body("currency").isIn(["KHR", "USD"]).withMessage("Choose KHR or USD."),
  body("laborAmount").isDecimal({ decimal_digits: "0,2" })
    .withMessage("Labor charge can have no more than two decimal places.")
    .bail().isFloat({ min: 0, max: 9999999999.99 })
    .withMessage("Enter a labor charge between 0 and 9,999,999,999.99.").toFloat(),
  body("notes").optional({ nullable: true }).isString().withMessage("Cost notes must be text.")
    .bail().trim().isLength({ max: 1000 }).withMessage("Cost notes cannot exceed 1000 characters."),
  body("materials").isArray({ max: 20 }).withMessage("Add no more than 20 material items."),
  body("materials.*.name").isString().withMessage("Enter a material name.")
    .bail().trim().notEmpty().withMessage("Enter a material name.")
    .bail().isLength({ max: 150 }).withMessage("Material names cannot exceed 150 characters."),
  body("materials.*.quantity").isDecimal({ decimal_digits: "0,2" })
    .withMessage("Material quantity can have no more than two decimal places.")
    .bail().isFloat({ gt: 0, max: 99999999.99 })
    .withMessage("Material quantity must be greater than 0.").toFloat(),
  body("materials.*.unitCost").isDecimal({ decimal_digits: "0,2" })
    .withMessage("Material cost can have no more than two decimal places.")
    .bail().isFloat({ min: 0, max: 9999999999.99 })
    .withMessage("Material cost must be 0 or greater.").toFloat(),
  body("materials").custom((items) => Array.isArray(items) && items.every(
    (item) => Number(item.quantity) * Number(item.unitCost) <= 999999999999.99
  )).withMessage("A material line total cannot exceed 999,999,999,999.99.")
];

router.post(
  "/",
  requireRole("student"),
  uploadPhotos,
  [
    body("roomNumber").isString().withMessage("Room number is required.")
      .bail().trim().notEmpty().withMessage("Room number is required.")
      .bail().isLength({ max: 20 }).withMessage("Room number cannot exceed 20 characters."),
    body("problemType").isString().withMessage("Choose a problem type.")
      .bail().matches(categoryKeyPattern).withMessage("Choose a valid problem category."),
    body("description").isString().withMessage("Description is required.")
      .bail().trim().isLength({ min: 5, max: 1000 })
      .withMessage("Description must be between 5 and 1000 characters.")
  ],
  validate,
  requestsController.createRequest
);

router.get(
  "/open",
  requireRole("manager", "technician"),
  [
    ...paginationRules,
    query("priority").optional().isIn(priorities).withMessage("Choose a valid priority.")
  ],
  validate,
  requestsController.listOpenRequests
);

router.get("/", listRules, validate, requestsController.listRequests);

router.patch(
  "/:id",
  requireRole("student"),
  uploadPhotos,
  [
    requestIdRule,
    body("roomNumber").isString().withMessage("Room number is required.")
      .bail().trim().notEmpty().withMessage("Room number is required.")
      .bail().isLength({ max: 20 }).withMessage("Room number cannot exceed 20 characters."),
    body("problemType").isString().withMessage("Choose a problem type.")
      .bail().matches(categoryKeyPattern).withMessage("Choose a valid problem category."),
    body("description").isString().withMessage("Description is required.")
      .bail().trim().isLength({ min: 5, max: 1000 })
      .withMessage("Description must be between 5 and 1000 characters.")
  ],
  validate,
  requestsController.updateRequest
);

router.delete(
  "/:id",
  requireRole("student"),
  [requestIdRule],
  validate,
  requestsController.deleteRequest
);

router.get(
  "/:id/photos/:photoId",
  [
    requestIdRule,
    param("photoId").isInt({ min: 1, max: 4294967295 })
      .withMessage("Photo ID must be a positive whole number.").toInt()
  ],
  validate,
  requestsController.getRequestPhoto
);

router.patch(
  "/:id/priority",
  requireRole("manager"),
  [
    requestIdRule,
    body("priority").isIn(priorities).withMessage("Choose normal or urgent priority.")
  ],
  validate,
  requestsController.updatePriority
);

router.patch(
  "/:id/assign",
  requireRole("manager"),
  [
    requestIdRule,
    body("technicianId").isInt({ min: 1, max: 4294967295 })
      .withMessage("Choose a valid technician.").toInt(),
    body("estimatedTime").isISO8601({ strict: true, strictSeparator: true })
      .withMessage("Enter an estimated time in ISO 8601 format.")
  ],
  validate,
  requestsController.assignRequest
);

router.patch(
  "/:id/status",
  requireRole("manager", "technician"),
  [
    requestIdRule,
    body("status").isIn(["In progress", "Done"])
      .withMessage("Choose the next valid request status.")
  ],
  validate,
  requestsController.updateStatus
);

router.post(
  "/:id/confirm",
  requireRole("student"),
  [requestIdRule],
  validate,
  requestsController.confirmRequest
);

router.post(
  "/:id/rating",
  requireRole("student"),
  [
    requestIdRule,
    body("rating").isInt({ min: 1, max: 5 })
      .withMessage("Rating must be a whole number from 1 to 5.")
      .bail().toInt()
  ],
  validate,
  requestsController.rateRequest
);

router.post(
  "/:id/reopen",
  requireRole("student"),
  [
    requestIdRule,
    body("reason").optional({ nullable: true }).isString()
      .withMessage("Reopen reason must be text.")
      .bail().trim().isLength({ max: 500 })
      .withMessage("Reopen reason cannot exceed 500 characters.")
  ],
  validate,
  requestsController.reopenRequest
);

router.get(
  "/:id/cost-reports",
  requireRole("manager", "technician"),
  [requestIdRule],
  validate,
  costReportsController.getRequestCostReports
);

router.post(
  "/:id/cost-reports",
  requireRole("technician"),
  [requestIdRule, ...costReportRules],
  validate,
  costReportsController.submitCostReport
);

router.patch(
  "/:id/cost-reports/:reportId/review",
  requireRole("manager"),
  [
    requestIdRule,
    param("reportId").isInt({ min: 1, max: 4294967295 })
      .withMessage("Cost report ID must be a positive whole number.").toInt(),
    body("decision").isIn(["approve", "changes_requested"])
      .withMessage("Choose whether to approve the report or request changes."),
    body("note").optional({ nullable: true }).isString().withMessage("Review note must be text.")
      .bail().trim().isLength({ max: 1000 }).withMessage("Review notes cannot exceed 1000 characters."),
    body("note").if(body("decision").equals("changes_requested")).isString()
      .bail().trim().notEmpty().withMessage("Explain what needs to be corrected.")
  ],
  validate,
  costReportsController.reviewCostReport
);

router.get(
  "/:id/messages",
  [
    requestIdRule,
    query("after").optional().isInt({ min: 0, max: 4294967295 })
      .withMessage("After must be a non-negative message ID.").toInt()
  ],
  validate,
  messagesController.listMessages
);

router.post(
  "/:id/messages",
  [
    requestIdRule,
    body("text").isString().withMessage("Message text is required.")
      .bail().trim().isLength({ min: 1, max: 500 })
      .withMessage("Message must be between 1 and 500 characters.")
  ],
  validate,
  messagesController.createMessage
);

router.get(
  "/:id",
  [requestIdRule],
  validate,
  requestsController.getRequest
);

module.exports = router;
