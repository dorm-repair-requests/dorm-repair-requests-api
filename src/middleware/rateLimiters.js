const { rateLimit } = require("express-rate-limit");

function limiter(limit, windowMs, message) {
  return rateLimit({
    limit,
    windowMs,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: "TOO_MANY_REQUESTS",
      message
    }
  });
}

const loginRateLimiter = limiter(
  10,
  15 * 60 * 1000,
  "Too many sign-in attempts. Please wait 15 minutes and try again."
);
const platformLoginRateLimiter = limiter(
  5,
  15 * 60 * 1000,
  "Too many sign-in attempts. Please wait 15 minutes and try again."
);
const signupRateLimiter = limiter(
  5,
  60 * 60 * 1000,
  "Too many sign-up attempts. Please wait an hour and try again."
);
const signupPaymentRateLimiter = limiter(
  5,
  15 * 60 * 1000,
  "Too many receipt upload attempts. Please wait 15 minutes and try again."
);
const emailVerificationRateLimiter = limiter(
  10,
  15 * 60 * 1000,
  "Too many verification attempts. Please wait 15 minutes and try again."
);
const contactRateLimiter = limiter(
  5,
  15 * 60 * 1000,
  "Too many messages. Please wait 15 minutes and try again."
);

module.exports = {
  contactRateLimiter,
  emailVerificationRateLimiter,
  loginRateLimiter,
  platformLoginRateLimiter,
  signupPaymentRateLimiter,
  signupRateLimiter
};
