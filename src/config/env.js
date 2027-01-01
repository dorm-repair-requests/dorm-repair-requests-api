const path = require("node:path");
const dotenv = require("dotenv");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const khqrPaymentUrl = process.env.KHQR_PAYMENT_URL
  ? process.env.KHQR_PAYMENT_URL.trim()
  : "";
const khqrAccountType = (process.env.KHQR_ACCOUNT_TYPE || "individual").trim().toLowerCase();
if (khqrPaymentUrl) {
  try {
    const paymentUrl = new URL(khqrPaymentUrl);
    if (paymentUrl.protocol !== "https:" || paymentUrl.username || paymentUrl.password) {
      throw new Error();
    }
  } catch {
    throw new Error("KHQR_PAYMENT_URL must be a valid HTTPS URL without embedded credentials.");
  }
}

const config = {
  port: Number.parseInt(process.env.PORT || "3000", 10),
  dbHost: process.env.DB_HOST || "127.0.0.1",
  dbPort: Number.parseInt(process.env.DB_PORT || "3306", 10),
  dbUser: process.env.DB_USER || "root",
  dbPassword: process.env.DB_PASSWORD || "",
  dbName: process.env.DB_NAME || "dormfix",
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  nodeEnv: process.env.NODE_ENV || "development",
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:5500",
  publicContactEmail: process.env.PUBLIC_CONTACT_EMAIL || "",
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: Number.parseInt(process.env.SMTP_PORT || "587", 10),
  smtpUser: process.env.SMTP_USER || "",
  smtpPassword: process.env.SMTP_PASSWORD || "",
  smtpFrom: process.env.SMTP_FROM || "",
  corsOrigins: (process.env.CORS_ORIGIN ||
    "http://localhost:5500,http://127.0.0.1:5500")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  uploadDir: path.resolve(__dirname, "../..", process.env.UPLOAD_DIR || "uploads"),
  maxUploadMb: Number.parseInt(process.env.MAX_UPLOAD_MB || "5", 10),
  khqrAccountType,
  khqrBakongAccountId: process.env.KHQR_BAKONG_ACCOUNT_ID
    ? process.env.KHQR_BAKONG_ACCOUNT_ID.trim()
    : "",
  khqrMerchantName: process.env.KHQR_MERCHANT_NAME
    ? process.env.KHQR_MERCHANT_NAME.trim()
    : "",
  khqrMerchantCity: process.env.KHQR_MERCHANT_CITY
    ? process.env.KHQR_MERCHANT_CITY.trim()
    : "",
  khqrMerchantId: process.env.KHQR_MERCHANT_ID
    ? process.env.KHQR_MERCHANT_ID.trim()
    : "",
  khqrAcquiringBank: process.env.KHQR_ACQUIRING_BANK
    ? process.env.KHQR_ACQUIRING_BANK.trim()
    : "",
  khqrImagePath: process.env.KHQR_IMAGE_PATH
    ? path.resolve(process.env.KHQR_IMAGE_PATH)
    : "",
  khqrPaymentUrl
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

if (!Number.isInteger(config.dbPort) || config.dbPort < 1 || config.dbPort > 65535) {
  throw new Error("DB_PORT must be a valid TCP port.");
}

if (!Number.isInteger(config.smtpPort) || config.smtpPort < 1 || config.smtpPort > 65535) {
  throw new Error("SMTP_PORT must be a valid TCP port.");
}

if (!["individual", "merchant"].includes(config.khqrAccountType)) {
  throw new Error("KHQR_ACCOUNT_TYPE must be either individual or merchant.");
}

try {
  const appUrl = new URL(config.appBaseUrl);
  if (
    !["http:", "https:"].includes(appUrl.protocol)
    || (config.nodeEnv === "production" && appUrl.protocol !== "https:")
  ) {
    throw new Error();
  }
} catch {
  throw new Error("APP_BASE_URL must be an absolute HTTP or HTTPS URL (HTTPS is required in production).");
}

module.exports = config;
