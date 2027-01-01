const {
  BakongKHQR,
  IndividualInfo,
  MerchantInfo,
  khqrData
} = require("bakong-khqr");
const QRCode = require("qrcode");
const config = require("../config/env");
const AppError = require("../utils/AppError");

const qrValidityMs = 30 * 60 * 1000;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function hasDynamicKhqrSettings() {
  return Boolean(
    config.khqrBakongAccountId
    || config.khqrMerchantName
    || config.khqrMerchantCity
    || config.khqrMerchantId
    || config.khqrAcquiringBank
    || config.khqrAccountType === "merchant"
  );
}

function isDynamicKhqrConfigured() {
  return Boolean(
    config.khqrBakongAccountId
    && config.khqrMerchantName
    && config.khqrMerchantCity
    && (config.khqrAccountType === "merchant"
      ? config.khqrMerchantId && config.khqrAcquiringBank
      : !config.khqrMerchantId && !config.khqrAcquiringBank)
  );
}

function getKhqrSummary() {
  const dynamicConfigured = isDynamicKhqrConfigured();
  return {
    mode: dynamicConfigured ? "dynamic" : (config.khqrImagePath ? "static" : "unconfigured"),
    configured: dynamicConfigured,
    accountType: config.khqrAccountType,
    merchantName: config.khqrMerchantName || "DormFix",
    merchantCity: config.khqrMerchantCity || "Phnom Penh",
    currency: "USD"
  };
}

function sanitizeTagText(value, maxLength, fallback) {
  const cleaned = String(value || "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, maxLength);
  return cleaned || fallback;
}

function buildPaymentKhqr({
  paymentId,
  amountUsd,
  billNumber,
  storeLabel = "DormFix",
  terminalLabel = "Subscription"
}) {
  if (!isDynamicKhqrConfigured()) {
    throw new AppError(
      503,
      "KHQR_CONFIGURATION_INVALID",
      "Complete the KHQR account, merchant name, and city settings before accepting payments."
    );
  }

  const numericAmount = Number(amountUsd);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new AppError(400, "INVALID_PAYMENT_AMOUNT", "The payment amount must be greater than zero.");
  }

  const amountCents = Math.round(numericAmount * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new AppError(400, "INVALID_PAYMENT_AMOUNT", "The payment amount is invalid.");
  }

  const formattedAmount = (amountCents / 100).toFixed(2);
  const resolvedBillNumber = sanitizeTagText(
    billNumber || `DF${paymentId}`,
    25,
    `DF${Date.now().toString().slice(-8)}`
  );
  const expiresAt = Date.now() + qrValidityMs;
  const optionalData = {
    currency: khqrData.currency.usd,
    amount: formattedAmount,
    billNumber: resolvedBillNumber,
    storeLabel: sanitizeTagText(storeLabel, 25, "DormFix"),
    terminalLabel: sanitizeTagText(terminalLabel, 25, "Subscription"),
    expirationTimestamp: expiresAt
  };

  const merchantInfo = config.khqrAccountType === "merchant"
    ? new MerchantInfo(
      config.khqrBakongAccountId,
      config.khqrMerchantName,
      config.khqrMerchantCity,
      config.khqrMerchantId,
      config.khqrAcquiringBank,
      optionalData
    )
    : new IndividualInfo(
      config.khqrBakongAccountId,
      config.khqrMerchantName,
      config.khqrMerchantCity,
      optionalData
    );

  const bakongKhqr = new BakongKHQR();
  const result = config.khqrAccountType === "merchant"
    ? bakongKhqr.generateMerchant(merchantInfo)
    : bakongKhqr.generateIndividual(merchantInfo);

  if (
    result.status.code !== 0
    || typeof result.data?.qr !== "string"
    || !BakongKHQR.verify(result.data.qr).isValid
  ) {
    throw new AppError(
      503,
      "KHQR_CONFIGURATION_INVALID",
      "The configured KHQR account details are invalid. Check the account ID and merchant information."
    );
  }

  return {
    qr: result.data.qr,
    expiresAt,
    amountUsd: formattedAmount,
    billNumber: resolvedBillNumber,
    merchantName: config.khqrMerchantName,
    merchantCity: config.khqrMerchantCity,
    currency: "USD"
  };
}

async function generatePaymentKhqr({
  paymentId,
  amountUsd,
  billNumber,
  storeLabel,
  terminalLabel
}) {
  const paymentQr = buildPaymentKhqr({
    paymentId,
    amountUsd,
    billNumber,
    storeLabel,
    terminalLabel
  });
  const buffer = await QRCode.toBuffer(paymentQr.qr, {
    type: "png",
    errorCorrectionLevel: "H",
    margin: 2,
    width: 520,
    color: {
      dark: "#0F172A",
      light: "#FFFFFF"
    }
  });
  if (!buffer.subarray(0, pngSignature.length).equals(pngSignature)) {
    throw new Error("The KHQR renderer did not produce a valid PNG image.");
  }
  return {
    buffer,
    qr: paymentQr.qr,
    expiresAt: paymentQr.expiresAt,
    amountUsd: paymentQr.amountUsd,
    billNumber: paymentQr.billNumber,
    merchantName: paymentQr.merchantName,
    merchantCity: paymentQr.merchantCity,
    currency: paymentQr.currency
  };
}

module.exports = {
  buildPaymentKhqr,
  generatePaymentKhqr,
  getKhqrSummary,
  hasDynamicKhqrSettings,
  isDynamicKhqrConfigured
};
