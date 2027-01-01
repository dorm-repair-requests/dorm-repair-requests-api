const db = require("../config/db");
const emailService = require("../services/email");
const AppError = require("../utils/AppError");

async function submitContactMessage(req, res, next) {
  try {
    const [adminRows] = await db.execute(
      `SELECT email
       FROM platform_admins
       WHERE is_active = 1
       ORDER BY id`
    );
    const recipients = adminRows
      .map((admin) => admin.email)
      .filter((email) => typeof email === "string" && email.trim());

    if (recipients.length === 0) {
      throw new AppError(
        503,
        "CONTACT_UNAVAILABLE",
        "The contact form is temporarily unavailable. Please try again later."
      );
    }

    await emailService.sendContactMessage({
      to: recipients,
      name: req.body.name,
      email: req.body.email,
      subject: req.body.subject,
      message: req.body.message
    });

    return res.status(202).json({
      message: "Thanks for reaching out. Your message was sent to the DormFix team."
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { submitContactMessage };
