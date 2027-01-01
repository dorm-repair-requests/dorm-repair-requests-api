const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  addUtcMonths,
  centsToUsd,
  priceToCents,
  unusedCreditCents
} = require("../src/services/paymentDates");

test("billing dates use UTC calendar months and clamp to the target month", () => {
  const start = new Date("2026-01-31T15:45:12.000Z");
  assert.equal(addUtcMonths(start, 1).toISOString(), "2026-02-28T15:45:12.000Z");
  assert.equal(addUtcMonths(start, 12).toISOString(), "2027-01-31T15:45:12.000Z");
});

test("checkout prices and unused-day credits are rounded down to cents", () => {
  assert.equal(priceToCents("19.00"), 1900);
  assert.equal(centsToUsd(1900), "19.00");
  assert.equal(
    unusedCreditCents(
      "90.00",
      "2026-12-01T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      "2026-12-16T08:00:00.000Z"
    ),
    4548
  );
  assert.equal(
    unusedCreditCents("90.00", "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z", "2027-01-01T00:00:00Z"),
    0
  );
});
