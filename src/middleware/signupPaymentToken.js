const jwt = require("jsonwebtoken");
const config = require("../config/env");
const AppError = require("../utils/AppError");

function requireSignupPaymentToken(req, res, next) {
  const authorization = req.get("authorization");
  const token = authorization && authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return next(new AppError(401, "UNAUTHORIZED", "This payment link is invalid or has expired."));
  }

  const dormId = Number(payload.dormId);
  if (
    payload.purpose !== "signup_payment"
    || String(payload.sub) !== req.params.id
    || !Number.isSafeInteger(dormId)
    || dormId < 1
  ) {
    return next(new AppError(401, "UNAUTHORIZED", "This payment link is invalid or has expired."));
  }

  req.user = { dormId, role: "manager" };
  return next();
}

module.exports = requireSignupPaymentToken;
