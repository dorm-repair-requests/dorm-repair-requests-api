const fs = require("node:fs/promises");
const path = require("node:path");
const mysql = require("mysql2/promise");
const config = require("../src/config/env");
const { migrateTenancy } = require("./migrate-tenancy");
const { migrateSaasPhase2 } = require("./migrate-saas-phase2");
const { migrateSaasPhase2Payments } = require("./migrate-saas-phase2-payments");

async function migrateRequestPhotos() {
  const connection = await mysql.createConnection({
    host: config.dbHost,
    port: config.dbPort,
    user: config.dbUser,
    password: config.dbPassword,
    database: config.dbName,
    multipleStatements: true,
    timezone: "Z"
  });

  try {
    const migration = await fs.readFile(
      path.join(__dirname, "migrate-request-photos.sql"),
      "utf8"
    );
    await connection.query(migration);
    const [columns] = await connection.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'requests'`
    );
    const columnNames = new Set(columns.map((column) => column.COLUMN_NAME));
    if (!columnNames.has("deleted_at")) {
      await connection.query("ALTER TABLE requests ADD COLUMN deleted_at DATETIME NULL");
    }
    if (!columnNames.has("deleted_by")) {
      await connection.query("ALTER TABLE requests ADD COLUMN deleted_by INT UNSIGNED NULL");
    }

    const [foreignKeys] = await connection.execute(
      `SELECT CONSTRAINT_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'requests'
         AND CONSTRAINT_NAME = 'fk_requests_deleted_by'`
    );
    if (foreignKeys.length === 0) {
      await connection.query(
        `ALTER TABLE requests
         ADD CONSTRAINT fk_requests_deleted_by
         FOREIGN KEY (deleted_by) REFERENCES users (id)
         ON UPDATE CASCADE ON DELETE RESTRICT`
      );
    }

    const editMigration = await fs.readFile(
      path.join(__dirname, "migrate-request-editing.sql"),
      "utf8"
    );
    await connection.query(editMigration);
    const dormManagementMigration = await fs.readFile(
      path.join(__dirname, "migrate-dorm-management.sql"),
      "utf8"
    );
    await connection.query(dormManagementMigration);

    const [userColumns] = await connection.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'`
    );
    const userColumnNames = new Set(userColumns.map((column) => column.COLUMN_NAME));
    const missingUserColumns = [
      ["is_active", "TINYINT(1) NOT NULL DEFAULT 1"],
      ["must_change_password", "TINYINT(1) NOT NULL DEFAULT 0"],
      ["phone_number", "VARCHAR(30) NULL"],
      ["profile_photo_file", "VARCHAR(255) NULL"],
      ["profile_photo_mime_type", "ENUM('image/jpeg', 'image/png') NULL"]
    ];
    for (const [column, definition] of missingUserColumns) {
      if (!userColumnNames.has(column)) {
        await connection.query(`ALTER TABLE users ADD COLUMN ${column} ${definition}`);
      }
    }

    const profileChangeMigration = await fs.readFile(
      path.join(__dirname, "migrate-profile-changes.sql"),
      "utf8"
    );
    await connection.query(profileChangeMigration);

    const [problemTypeColumns] = await connection.execute(
      `SELECT COLUMN_TYPE
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'requests'
         AND COLUMN_NAME = 'problem_type'`
    );
    if (problemTypeColumns[0] && problemTypeColumns[0].COLUMN_TYPE.toLowerCase() !== "varchar(50)") {
      const [problemTypeForeignKeys] = await connection.execute(
        `SELECT CONSTRAINT_NAME
         FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'requests'
           AND COLUMN_NAME = 'problem_type'
           AND REFERENCED_TABLE_NAME = 'problem_categories'`
      );
      for (const foreignKey of problemTypeForeignKeys) {
        await connection.query(
          `ALTER TABLE requests DROP FOREIGN KEY \`${foreignKey.CONSTRAINT_NAME}\``
        );
      }
      await connection.query(
        "ALTER TABLE requests MODIFY problem_type VARCHAR(50) NOT NULL"
      );
    }

    const [completionColumns] = await connection.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'requests'
         AND COLUMN_NAME = 'completed_at'`
    );
    if (completionColumns.length === 0) {
      await connection.query("ALTER TABLE requests ADD COLUMN completed_at DATETIME NULL");
    }
    await connection.query(
      `UPDATE requests request
       SET completed_at = COALESCE(
         (
           SELECT MAX(history.changed_at)
           FROM status_history history
           WHERE history.request_id = request.id AND history.status = 'Done'
         ),
         request.updated_at
       )
       WHERE request.status = 'Done' AND request.completed_at IS NULL`
    );

    const repairCostsMigration = await fs.readFile(
      path.join(__dirname, "migrate-repair-costs.sql"),
      "utf8"
    );
    await connection.query(repairCostsMigration);
    await migrateTenancy(connection);
    await migrateSaasPhase2(connection);
    await migrateSaasPhase2Payments(connection);

    console.log("DormFix schema, tenant separation, signup, and payment support are ready.");
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  migrateRequestPhotos().catch((error) => {
    console.error("Request photo migration failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = { migrateRequestPhotos };
