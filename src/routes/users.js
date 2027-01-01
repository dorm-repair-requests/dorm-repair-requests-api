const express = require("express");
const { body, param, query } = require("express-validator");
const usersController = require("../controllers/usersController");
const { uploadProfilePhoto } = require("../middleware/uploadProfilePhoto");
const requireRole = require("../middleware/requireRole");
const validate = require("../middleware/validate");

const router = express.Router();
const accountIdRule = param("id").isInt({ min: 1, max: 4294967295 })
  .withMessage("Account ID must be a positive whole number.").toInt();
const nameRule = body("name").isString().withMessage("Name is required.")
  .bail().trim().notEmpty().withMessage("Name is required.")
  .bail().isLength({ max: 100 }).withMessage("Name cannot exceed 100 characters.");
const loginRule = body("login").isString().withMessage("Login name is required.")
  .bail().trim().matches(/^[A-Za-z0-9._-]{3,50}$/)
  .withMessage("Login name must be 3 to 50 letters, numbers, dots, underscores, or hyphens.");
const roomRule = body("roomNumber").isString().withMessage("Room number is required.")
  .bail().trim().notEmpty().withMessage("Room number is required.")
  .bail().isLength({ max: 20 }).withMessage("Room number cannot exceed 20 characters.");
const phoneNumberRule = body("phoneNumber").optional({ nullable: true })
  .isString().withMessage("Phone number must be text.")
  .bail().trim().isLength({ max: 30 })
  .withMessage("Phone number cannot exceed 30 characters.");
const temporaryPasswordRule = body("temporaryPassword")
  .isString().withMessage("A temporary password is required.")
  .bail().isLength({ min: 12, max: 72 })
  .withMessage("Temporary password must be between 12 and 72 characters.")
  .bail().custom((value) => Buffer.byteLength(value, "utf8") <= 72)
  .withMessage("Temporary password must be 72 bytes or fewer.");

router.get(
  "/me/profile-change",
  requireRole("student"),
  usersController.getMyProfileChange
);

router.post(
  "/me/profile-change",
  requireRole("student"),
  [nameRule, roomRule, phoneNumberRule],
  validate,
  usersController.submitMyProfileChange
);

router.get(
  "/profile-change-requests",
  requireRole("manager"),
  usersController.listProfileChangeRequests
);

router.patch(
  "/profile-change-requests/:id",
  requireRole("manager"),
  [
    param("id").isInt({ min: 1, max: 4294967295 })
      .withMessage("Profile change request ID must be a positive whole number.").toInt(),
    body("decision").isIn(["approve", "reject"])
      .withMessage("Choose whether to approve or reject the profile change.")
  ],
  validate,
  usersController.reviewProfileChange
);

router.get(
  "/",
  requireRole("manager"),
  [
    query("role").optional().isIn(["student", "manager", "technician"])
      .withMessage("Choose a valid account role.")
  ],
  validate,
  usersController.listUsers
);

router.post(
  "/",
  requireRole("manager"),
  [
    nameRule,
    loginRule,
    body("role").isIn(["student", "technician"])
      .withMessage("Create a student or technician account."),
    body("roomNumber").if(body("role").equals("student")).customSanitizer((value) => value)
      .isString().withMessage("Room number is required.")
      .bail().trim().notEmpty().withMessage("Room number is required.")
      .bail().isLength({ max: 20 }).withMessage("Room number cannot exceed 20 characters."),
    phoneNumberRule,
    temporaryPasswordRule
  ],
  validate,
  usersController.createUser
);

router.put(
  "/me/photo",
  uploadProfilePhoto,
  usersController.updateProfilePhoto
);

router.get("/me/photo", usersController.getProfilePhoto);
router.delete("/me/photo", usersController.deleteProfilePhoto);

router.get(
  "/:id/photo",
  requireRole("manager"),
  [accountIdRule],
  validate,
  usersController.getAccountProfilePhoto
);

router.patch(
  "/:id",
  requireRole("manager"),
  [
    accountIdRule,
    nameRule,
    loginRule,
    phoneNumberRule,
    body("roomNumber").optional().isString().withMessage("Room number must be text.")
      .bail().trim().isLength({ max: 20 }).withMessage("Room number cannot exceed 20 characters.")
  ],
  validate,
  usersController.updateUser
);

router.patch(
  "/:id/status",
  requireRole("manager"),
  [
    accountIdRule,
    body("active").isBoolean().withMessage("Choose whether the account is active.")
      .bail().toBoolean()
  ],
  validate,
  usersController.setUserStatus
);

router.patch(
  "/:id/temporary-password",
  requireRole("manager"),
  [accountIdRule, temporaryPasswordRule],
  validate,
  usersController.resetTemporaryPassword
);

module.exports = router;
