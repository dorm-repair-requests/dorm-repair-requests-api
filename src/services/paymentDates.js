function addUtcMonths(value, months) {
  const start = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(start.getTime()) || !Number.isInteger(months) || months < 1) {
    throw new TypeError("A valid start date and positive whole-month period are required.");
  }

  const firstDay = new Date(Date.UTC(
    start.getUTCFullYear(),
    start.getUTCMonth() + months,
    1
  ));
  const lastDay = new Date(Date.UTC(
    firstDay.getUTCFullYear(),
    firstDay.getUTCMonth() + 1,
    0
  )).getUTCDate();

  return new Date(Date.UTC(
    firstDay.getUTCFullYear(),
    firstDay.getUTCMonth(),
    Math.min(start.getUTCDate(), lastDay),
    start.getUTCHours(),
    start.getUTCMinutes(),
    start.getUTCSeconds(),
    start.getUTCMilliseconds()
  ));
}

function priceToCents(value) {
  const match = String(value).match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) {
    throw new TypeError("The stored plan price is not a valid USD amount.");
  }
  return Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0") || 0);
}

function centsToUsd(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new TypeError("A non-negative whole-cent amount is required.");
  }
  return (cents / 100).toFixed(2);
}

function unusedCreditCents(pricePaid, startsAt, endsAt, now = new Date()) {
  const priceCents = priceToCents(pricePaid);
  const start = new Date(startsAt).getTime();
  const end = new Date(endsAt).getTime();
  const current = new Date(now).getTime();
  const duration = end - start;
  if (duration <= 0 || current >= end) {
    return 0;
  }
  if (current <= start) {
    return priceCents;
  }
  return Math.floor(priceCents * (end - current) / duration);
}

module.exports = { addUtcMonths, centsToUsd, priceToCents, unusedCreditCents };
