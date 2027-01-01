const { createHash, randomBytes } = require("node:crypto");

function createEmailToken() {
  return randomBytes(32).toString("hex");
}

function hashEmailToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

module.exports = { createEmailToken, hashEmailToken };
