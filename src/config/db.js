const mysql = require("mysql2");
const config = require("./env");

const pool = mysql.createPool({
  host: config.dbHost,
  port: config.dbPort,
  user: config.dbUser,
  password: config.dbPassword,
  database: config.dbName,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
  timezone: "Z"
}).promise();

pool.pool.on("connection", (connection) => {
  connection.query("SET time_zone = '+00:00'", (error) => {
    if (error) {
      console.error("Could not set MySQL session time zone to UTC:", error.message);
      connection.destroy();
    }
  });
});

module.exports = pool;
