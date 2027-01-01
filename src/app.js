const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const config = require("./config/env");
const authenticate = require("./middleware/auth");
const errorHandler = require("./middleware/errorHandler");
const { enforceSubscriptionAccess } = require("./middleware/subscriptionAccess");
const AppError = require("./utils/AppError");
const authRoutes = require("./routes/auth");
const dormRoutes = require("./routes/dorms");
const plansRoutes = require("./routes/plans");
const signupRoutes = require("./routes/signup");
const billingRoutes = require("./routes/billing");
const platformRoutes = require("./routes/platform");
const notificationRoutes = require("./routes/notifications");
const requestRoutes = require("./routes/requests");
const reportRoutes = require("./routes/reports");
const problemCategoryRoutes = require("./routes/problemCategories");
const settingsRoutes = require("./routes/settings");
const userRoutes = require("./routes/users");
const brandingRoutes = require("./routes/branding");
const contactRoutes = require("./routes/contact");

const app = express();

app.use(cors({
  origin(origin, callback) {
    if (!origin || config.corsOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new AppError(403, "FORBIDDEN", "This origin is not allowed."));
  },
  optionsSuccessStatus: 204,
  exposedHeaders: ["X-KHQR-Mode", "X-KHQR-Expires-At", "X-KHQR-Amount", "X-KHQR-Currency", "X-KHQR-Merchant", "X-KHQR-Bill-Number", "X-KHQR-Plan"]
}));
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));

app.use("/api", authenticate);
app.use("/api/contact", contactRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/dorms", dormRoutes);
app.use("/api/branding", brandingRoutes);
app.use("/api/plans", plansRoutes);
app.use("/api/signup", signupRoutes);
app.use("/api", (req, res, next) => {
  const passwordChangeAllowedRoutes = new Set(["/auth/me", "/auth/change-password"]);
  if (req.user && req.user.mustChangePassword && !passwordChangeAllowedRoutes.has(req.path)) {
    return next(new AppError(
      403,
      "PASSWORD_CHANGE_REQUIRED",
      "Change your temporary password before using DormFix."
    ));
  }
  return next();
});
app.use("/api", enforceSubscriptionAccess);
app.use("/api/billing", billingRoutes);
app.use("/api/platform", platformRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/categories", problemCategoryRoutes);
app.use("/api", (req, res, next) => {
  next(new AppError(404, "NOT_FOUND", "The requested API route was not found."));
});
app.use(errorHandler);

module.exports = app;
