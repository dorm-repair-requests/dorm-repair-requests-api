const AppError = require("../utils/AppError");
const { canWriteToDorm, gracePeriodDays } = require("../services/subscriptionAccess");
const writeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isBillingWrite(req) {
  return req.user.role === "manager"
    && req.method === "POST"
    && (
      req.path === "/billing/checkout"
      || req.path === "/billing/cancel"
      || /^\/billing\/payments\/\d+\/receipt$/.test(req.path)
    );
}

async function enforceSubscriptionAccess(req, res, next) {
  if (
    !req.user
    || req.user.role === "platform_admin"
    || req.path === "/platform"
    || req.path.startsWith("/platform/")
    || !writeMethods.has(req.method)
    || isBillingWrite(req)
  ) {
    return next();
  }

  try {
    if (!await canWriteToDorm(req.user.dormId)) {
      throw new AppError(
        403,
        "SUBSCRIPTION_READ_ONLY",
        "This dorm is read-only because its subscription has ended. Renew the plan to continue making changes."
      );
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = { enforceSubscriptionAccess, gracePeriodDays };
