const bcrypt = require("bcryptjs");
const db = require("../src/config/db");

function readCredentials() {
  const name = (process.env.PLATFORM_ADMIN_NAME || "").trim();
  const email = (process.env.PLATFORM_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD || "";

  if (!name || name.length > 100) {
    throw new Error("Set PLATFORM_ADMIN_NAME to a name of 1 to 100 characters.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Set PLATFORM_ADMIN_EMAIL to a valid email address.");
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Set PLATFORM_ADMIN_PASSWORD to 12 to 72 UTF-8 bytes.");
  }

  return { email, name, password };
}

async function createPlatformAdmin() {
  const { email, name, password } = readCredentials();
  const passwordHash = await bcrypt.hash(password, 12);
  await db.execute(
    `INSERT INTO platform_admins (name, email, password_hash)
     VALUES (?, ?, ?)`,
    [name, email, passwordHash]
  );
  console.info(`Platform administrator created for ${email}.`);
}

if (require.main === module) {
  createPlatformAdmin()
    .catch((error) => {
      console.error("Could not create platform administrator:", error.message);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}

module.exports = { createPlatformAdmin, readCredentials };
