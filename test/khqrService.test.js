const assert = require("node:assert/strict");
const { BakongKHQR } = require("bakong-khqr");
const { test } = require("node:test");
const config = require("../src/config/env");
const {
  buildPaymentKhqr,
  generatePaymentKhqr,
  hasDynamicKhqrSettings,
  isDynamicKhqrConfigured
} = require("../src/services/khqr");

const configKeys = [
  "khqrAccountType",
  "khqrBakongAccountId",
  "khqrMerchantName",
  "khqrMerchantCity",
  "khqrMerchantId",
  "khqrAcquiringBank"
];

function saveKhqrConfig() {
  return Object.fromEntries(configKeys.map((key) => [key, config[key]]));
}

function restoreKhqrConfig(original) {
  Object.assign(config, original);
}

test("dynamic individual KHQR encodes the payment amount and renders a PNG", async () => {
  const original = saveKhqrConfig();
  Object.assign(config, {
    khqrAccountType: "individual",
    khqrBakongAccountId: "dormfix@abaa",
    khqrMerchantName: "DormFix",
    khqrMerchantCity: "Phnom Penh",
    khqrMerchantId: "",
    khqrAcquiringBank: ""
  });

  try {
    const paymentQr = buildPaymentKhqr({ paymentId: 201, amountUsd: "90.00" });
    const decoded = BakongKHQR.decode(paymentQr.qr).data;
    assert.equal(BakongKHQR.verify(paymentQr.qr).isValid, true);
    assert.equal(decoded.pointofInitiationMethod, "12");
    assert.equal(decoded.transactionCurrency, "840");
    assert.equal(decoded.transactionAmount, "90.00");
    assert.equal(decoded.billNumber, "DF201");
    assert.ok(Number(decoded.expirationTimestamp) > Number(decoded.creationTimestamp));
    const validityMs = Number(decoded.expirationTimestamp) - Number(decoded.creationTimestamp);
    assert.ok(validityMs > 29 * 60 * 1000 && validityMs <= 30 * 60 * 1000);

    const image = await generatePaymentKhqr({ paymentId: 201, amountUsd: "90.00" });
    assert.deepEqual([...image.buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.ok(image.expiresAt > Date.now());
  } finally {
    restoreKhqrConfig(original);
  }
});

test("partial dynamic KHQR settings are rejected instead of falling back silently", () => {
  const original = saveKhqrConfig();
  Object.assign(config, {
    khqrAccountType: "merchant",
    khqrBakongAccountId: "merchant@bank",
    khqrMerchantName: "DormFix",
    khqrMerchantCity: "Phnom Penh",
    khqrMerchantId: "",
    khqrAcquiringBank: ""
  });

  try {
    assert.equal(hasDynamicKhqrSettings(), true);
    assert.equal(isDynamicKhqrConfigured(), false);
    assert.throws(
      () => buildPaymentKhqr({ paymentId: 203, amountUsd: "19.99" }),
      (error) => error.code === "KHQR_CONFIGURATION_INVALID"
    );
  } finally {
    restoreKhqrConfig(original);
  }
});

test("dynamic merchant KHQR requires and encodes merchant identifiers", () => {
  const original = saveKhqrConfig();
  Object.assign(config, {
    khqrAccountType: "merchant",
    khqrBakongAccountId: "merchant@bank",
    khqrMerchantName: "DormFix",
    khqrMerchantCity: "Phnom Penh",
    khqrMerchantId: "123456789",
    khqrAcquiringBank: "DEVBKKHPXXX"
  });

  try {
    const paymentQr = buildPaymentKhqr({ paymentId: 202, amountUsd: "19.99" });
    const decoded = BakongKHQR.decode(paymentQr.qr).data;
    assert.equal(decoded.merchantType, "30");
    assert.equal(decoded.merchantID, "123456789");
    assert.equal(decoded.acquiringBank, "DEVBKKHPXXX");
    assert.equal(decoded.transactionAmount, "19.99");
  } finally {
    restoreKhqrConfig(original);
  }
});
