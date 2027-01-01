const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
const config = require("../src/config/env");
const db = require("../src/config/db");
const { seedDemoData } = require("./seed");

async function resetDatabase() {
  try {
    const connection = await mysql.createConnection({
      host: config.dbHost,
      port: config.dbPort,
      user: config.dbUser,
      password: config.dbPassword,
      multipleStatements: true,
      timezone: "Z"
    });

    try {
      await connection.query("DROP DATABASE IF EXISTS dormfix");
      const schema = await fs.readFile(path.join(__dirname, "schema.sql"), "utf8");
      await connection.query(schema);
      console.log("Created the dormfix database schema.");
    } finally {
      await connection.end();
    }

    await seedDemoData();
  } finally {
    await db.end();
  }
}

resetDatabase().catch((error) => {
  console.error("Database reset failed:", error.message);
  process.exitCode = 1;
});
