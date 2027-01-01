const express = require("express");
const { param, query } = require("express-validator");
const notificationsController = require("../controllers/notificationsController");
const validate = require("../middleware/validate");

const router = express.Router();

router.get(
  "/",
  [
    query("unread").optional().isBoolean().withMessage("Unread must be true or false.")
      .bail().toBoolean()
  ],
  validate,
  notificationsController.listNotifications
);

router.patch(
  "/:id/read",
  [
    param("id").isInt({ min: 1, max: 4294967295 })
      .withMessage("Notification ID must be a positive whole number.").toInt()
  ],
  validate,
  notificationsController.markNotificationRead
);

module.exports = router;
