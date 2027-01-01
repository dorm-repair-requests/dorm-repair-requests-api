const nodemailer = require("nodemailer");
const config = require("../config/env");

let transporter;

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function getTransporter() {
  const smtpConfigured = Boolean(
    config.smtpHost || config.smtpFrom || config.smtpUser || config.smtpPassword
  );
  if (!smtpConfigured) {
    if (config.nodeEnv !== "production") {
      return null;
    }
    throw new Error("SMTP_HOST and SMTP_FROM are required to send email in production.");
  }
  if (!config.smtpHost || !config.smtpFrom || Boolean(config.smtpUser) !== Boolean(config.smtpPassword)) {
    throw new Error("Configure SMTP_HOST, SMTP_FROM, and both SMTP_USER and SMTP_PASSWORD when authentication is required.");
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === 465,
      auth: config.smtpUser
        ? { user: config.smtpUser, pass: config.smtpPassword }
        : undefined
    });
  }
  return transporter;
}

async function sendVerificationEmail({ to, managerName, verificationUrl }) {
  const text = [
    `Hello ${managerName},`,
    "",
    "Verify your DormFix email address to activate your dorm's 14-day free trial:",
    verificationUrl,
    "",
    "This link expires in 24 hours. If you did not request this, you can ignore this email."
  ].join("\n");
  const mailer = getTransporter();

  if (!mailer) {
    console.info(`[DormFix email] To: ${to}\n${text}`);
    return;
  }

  await mailer.sendMail({
    from: config.smtpFrom,
    to,
    subject: "Verify your DormFix email",
    text,
    html: `<p>Hello ${escapeHtml(managerName)},</p>
      <p>Verify your DormFix email address to activate your dorm's 14-day free trial.</p>
      <p><a href="${escapeHtml(verificationUrl)}">Verify email address</a></p>
      <p>This link expires in 24 hours. If you did not request this, you can ignore this email.</p>`
  });
}

async function sendContactMessage({ to, name, email, subject, message }) {
  const text = [
    "New message from the DormFix contact page",
    "",
    `Name: ${name}`,
    `Email: ${email}`,
    `Subject: ${subject}`,
    "",
    message
  ].join("\n");
  const mailer = getTransporter();

  if (!mailer) {
    console.info(`[DormFix contact] To: ${to}\n${text}`);
    return;
  }

  await mailer.sendMail({
    from: config.smtpFrom,
    to,
    replyTo: email,
    subject: "New message from the DormFix contact page",
    text,
    html: `<h2>New message from the DormFix contact page</h2>
      <p><strong>Name:</strong> ${escapeHtml(name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(email)}</p>
      <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
      <p>${escapeHtml(message).replace(/\r?\n/g, "<br>")}</p>`
  });
}

async function sendPaymentReceivedEmail({ to, managerName, planName, amountUsd }) {
  const billingUrl = new URL("/staff/billing.html", config.appBaseUrl).toString();
  const text = [
    `Hello ${managerName},`,
    "",
    `We received your payment receipt for ${planName} ($${amountUsd.toFixed(2)} USD).`,
    "The DormFix team will review it and email you when the payment is approved or rejected.",
    "",
    `View billing: ${billingUrl}`
  ].join("\n");
  const mailer = getTransporter();

  if (!mailer) {
    console.info(`[DormFix email] To: ${to}\n${text}`);
    return;
  }

  await mailer.sendMail({
    from: config.smtpFrom,
    to,
    subject: "DormFix received your payment receipt",
    text,
    html: `<p>Hello ${escapeHtml(managerName)},</p>
      <p>We received your payment receipt for ${escapeHtml(planName)} ($${amountUsd.toFixed(2)} USD).</p>
      <p>The DormFix team will review it and email you when the payment is approved or rejected.</p>
      <p><a href="${escapeHtml(billingUrl)}">View billing</a></p>`
  });
}

async function sendPaymentDecisionEmail({
  approved,
  to,
  managerName,
  dormName,
  planName,
  amountUsd,
  endsAt,
  rejectReason
}) {
  const billingUrl = new URL("/staff/billing.html", config.appBaseUrl).toString();
  const status = approved ? "approved" : "rejected";
  const ending = approved
    ? `Your ${planName} subscription is active through ${endsAt.toISOString().slice(0, 10)} UTC.`
    : `Reason: ${rejectReason}`;
  const text = [
    `Hello ${managerName},`,
    "",
    `Your payment for ${planName} ($${amountUsd.toFixed(2)} USD) was ${status}.`,
    ending,
    "",
    `Dorm: ${dormName}`,
    `View billing: ${billingUrl}`
  ].join("\n");
  const mailer = getTransporter();

  if (!mailer) {
    console.info(`[DormFix email] To: ${to}\n${text}`);
    return;
  }

  await mailer.sendMail({
    from: config.smtpFrom,
    to,
    subject: `DormFix payment ${status}`,
    text,
    html: `<p>Hello ${escapeHtml(managerName)},</p>
      <p>Your payment for ${escapeHtml(planName)} ($${amountUsd.toFixed(2)} USD) was ${status}.</p>
      <p>${escapeHtml(ending)}</p>
      <p>Dorm: ${escapeHtml(dormName)}</p>
      <p><a href="${escapeHtml(billingUrl)}">View billing</a></p>`
  });
}

async function sendSubscriptionReminder({ to, managerName, planName, daysRemaining, endsAt }) {
  const billingUrl = new URL("/staff/billing.html", config.appBaseUrl).toString();
  const endDate = endsAt.toISOString().slice(0, 10);
  const text = [
    `Hello ${managerName},`,
    "",
    `Your DormFix ${planName} subscription ends in ${daysRemaining} days (${endDate} UTC).`,
    "Renew before it ends to keep making changes in your dorm.",
    "",
    `View plan and billing: ${billingUrl}`
  ].join("\n");
  const mailer = getTransporter();

  if (!mailer) {
    console.info(`[DormFix email] To: ${to}\n${text}`);
    return;
  }

  await mailer.sendMail({
    from: config.smtpFrom,
    to,
    subject: `DormFix plan ends in ${daysRemaining} days`,
    text,
    html: `<p>Hello ${escapeHtml(managerName)},</p>
      <p>Your DormFix ${escapeHtml(planName)} subscription ends in ${daysRemaining} days (${endDate} UTC).</p>
      <p>Renew before it ends to keep making changes in your dorm.</p>
      <p><a href="${escapeHtml(billingUrl)}">View plan and billing</a></p>`
  });
}

async function sendSubscriptionExpired({ to, managerName, dormName, billingUrl }) {
  const text = [
    `Hello ${managerName},`,
    "",
    `The DormFix subscription for ${dormName} has ended. Your dorm is now read-only.`,
    "Your dorm data has not been deleted. Renew the plan to restore changes.",
    "",
    `View plan and billing: ${billingUrl}`
  ].join("\n");
  const mailer = getTransporter();

  if (!mailer) {
    console.info(`[DormFix email] To: ${to}\n${text}`);
    return;
  }

  await mailer.sendMail({
    from: config.smtpFrom,
    to,
    subject: "DormFix subscription ended",
    text,
    html: `<p>Hello ${escapeHtml(managerName)},</p>
      <p>The DormFix subscription for ${escapeHtml(dormName)} has ended. Your dorm is now read-only.</p>
      <p>Your dorm data has not been deleted. Renew the plan to restore changes.</p>
      <p><a href="${escapeHtml(billingUrl)}">View plan and billing</a></p>`
  });
}

module.exports = {
  sendContactMessage,
  sendPaymentDecisionEmail,
  sendPaymentReceivedEmail,
  sendSubscriptionExpired,
  sendSubscriptionReminder,
  sendVerificationEmail
};
