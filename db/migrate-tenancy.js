async function listColumns(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, EXTRA
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName]
  );
  return rows;
}

async function hasIndex(connection, tableName, indexName) {
  const [rows] = await connection.execute(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?
     LIMIT 1`,
    [tableName, indexName]
  );
  return rows.length > 0;
}

async function hasConstraint(connection, tableName, constraintName, type) {
  const [rows] = await connection.execute(
    `SELECT CONSTRAINT_NAME
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND CONSTRAINT_NAME = ?
       AND CONSTRAINT_TYPE = ?
     LIMIT 1`,
    [tableName, constraintName, type]
  );
  return rows.length > 0;
}

async function ensureColumn(connection, tableName, columnName, definition) {
  const columns = await listColumns(connection, tableName);
  if (!columns.some((column) => column.COLUMN_NAME === columnName)) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`
    );
  }
}

async function ensureIndex(connection, tableName, indexName, definition) {
  if (!await hasIndex(connection, tableName, indexName)) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` ADD ${definition}`
    );
  }
}

async function ensureForeignKey(connection, tableName, constraintName, definition) {
  if (!await hasConstraint(connection, tableName, constraintName, "FOREIGN KEY")) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` ADD CONSTRAINT \`${constraintName}\` ${definition}`
    );
  }
}

async function dropForeignKeyIfPresent(connection, tableName, constraintName) {
  if (await hasConstraint(connection, tableName, constraintName, "FOREIGN KEY")) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` DROP FOREIGN KEY \`${constraintName}\``
    );
  }
}

async function migrateTenancy(connection) {
  await connection.query(
    `CREATE TABLE IF NOT EXISTS dorms (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT,
       name VARCHAR(100) NOT NULL,
       slug VARCHAR(100) NOT NULL,
       status ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
       archived_at DATETIME NULL,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       UNIQUE KEY uq_dorms_slug (slug),
       KEY idx_dorms_status_created (status, created_at)
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await ensureColumn(connection, "dorms", "archived_at", "DATETIME NULL");
  await connection.execute(
    `INSERT IGNORE INTO dorms (name, slug) VALUES ('Demo Dorm', 'demo-dorm')`
  );
  const [dormRows] = await connection.execute(
    "SELECT id FROM dorms WHERE slug = 'demo-dorm' LIMIT 1"
  );
  if (!dormRows[0]) {
    throw new Error("The Demo Dorm tenant could not be initialized.");
  }
  const demoDormId = dormRows[0].id;

  for (const tableName of [
    "users",
    "requests",
    "problem_categories",
    "system_settings",
    "notifications"
  ]) {
    await ensureColumn(connection, tableName, "dorm_id", "INT UNSIGNED NULL");
  }

  await dropForeignKeyIfPresent(connection, "requests", "fk_requests_student");
  await dropForeignKeyIfPresent(connection, "requests", "fk_requests_technician");
  await dropForeignKeyIfPresent(connection, "requests", "fk_requests_deleted_by");
  await dropForeignKeyIfPresent(connection, "requests", "fk_requests_problem_category");
  await dropForeignKeyIfPresent(connection, "notifications", "fk_notifications_user");
  await dropForeignKeyIfPresent(connection, "notifications", "fk_notifications_request");

  for (const tableName of [
    "users",
    "requests",
    "problem_categories",
    "system_settings",
    "notifications"
  ]) {
    await connection.execute(
      `UPDATE \`${tableName}\` SET dorm_id = ? WHERE dorm_id IS NULL`,
      [demoDormId]
    );
  }

  const [settingsChecks] = await connection.execute(
    `SELECT CONSTRAINT_NAME
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'system_settings'
       AND CONSTRAINT_NAME = 'chk_system_settings_singleton'
       AND CONSTRAINT_TYPE = 'CHECK'`
  );
  if (settingsChecks.length > 0) {
    await connection.query(
      "ALTER TABLE system_settings DROP CONSTRAINT chk_system_settings_singleton"
    );
  }
  const settingsColumns = await listColumns(connection, "system_settings");
  const settingsId = settingsColumns.find((column) => column.COLUMN_NAME === "id");
  if (
    settingsId
    && (settingsId.COLUMN_TYPE.toLowerCase() !== "int unsigned"
      || !settingsId.EXTRA.toLowerCase().includes("auto_increment"))
  ) {
    await connection.query(
      "ALTER TABLE system_settings MODIFY COLUMN id INT UNSIGNED NOT NULL AUTO_INCREMENT"
    );
  }
  const [settingsRows] = await connection.execute(
    "SELECT id FROM system_settings WHERE dorm_id = ? LIMIT 1",
    [demoDormId]
  );
  if (settingsRows.length === 0) {
    await connection.execute(
      `INSERT INTO system_settings (dorm_id, dorm_name)
       SELECT id, name FROM dorms WHERE id = ?`,
      [demoDormId]
    );
  }

  const [categoryPrimaryKey] = await connection.execute(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'problem_categories'
       AND CONSTRAINT_NAME = 'PRIMARY'
     ORDER BY ORDINAL_POSITION`
  );
  const primaryKeyColumns = categoryPrimaryKey.map((column) => column.COLUMN_NAME);
  if (
    primaryKeyColumns.length !== 2
    || primaryKeyColumns[0] !== "dorm_id"
    || primaryKeyColumns[1] !== "category_key"
  ) {
    const [categoryForeignKeys] = await connection.execute(
      `SELECT DISTINCT CONSTRAINT_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'requests'
         AND REFERENCED_TABLE_NAME = 'problem_categories'`
    );
    for (const foreignKey of categoryForeignKeys) {
      await connection.query(
        `ALTER TABLE requests DROP FOREIGN KEY \`${foreignKey.CONSTRAINT_NAME}\``
      );
    }
    if (
      primaryKeyColumns.length > 0
      && (primaryKeyColumns.length !== 1 || primaryKeyColumns[0] !== "category_key")
    ) {
      throw new Error("The problem_categories primary key has an unsupported shape.");
    }
    if (primaryKeyColumns.length === 1) {
      await connection.query("ALTER TABLE problem_categories DROP PRIMARY KEY");
    }
    await connection.query(
      "ALTER TABLE problem_categories ADD PRIMARY KEY (dorm_id, category_key)"
    );
  }

  for (const tableName of [
    "users",
    "requests",
    "problem_categories",
    "system_settings",
    "notifications"
  ]) {
    const columns = await listColumns(connection, tableName);
    const dormColumn = columns.find((column) => column.COLUMN_NAME === "dorm_id");
    if (!dormColumn || dormColumn.IS_NULLABLE === "YES") {
      await connection.query(
        `ALTER TABLE \`${tableName}\` MODIFY COLUMN dorm_id INT UNSIGNED NOT NULL`
      );
    }
  }

  const [globalLoginIndexes] = await connection.execute(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'users'
       AND NON_UNIQUE = 0
       AND INDEX_NAME <> 'PRIMARY'
     GROUP BY INDEX_NAME
     HAVING COUNT(*) = 1 AND MIN(COLUMN_NAME) = 'login'`
  );
  for (const index of globalLoginIndexes) {
    await connection.query(
      `ALTER TABLE users DROP INDEX \`${index.INDEX_NAME}\``
    );
  }
  await ensureIndex(
    connection,
    "users",
    "uq_users_dorm_login",
    "UNIQUE KEY uq_users_dorm_login (dorm_id, login)"
  );
  await ensureIndex(
    connection,
    "users",
    "uq_users_dorm_id",
    "UNIQUE KEY uq_users_dorm_id (dorm_id, id)"
  );
  await ensureIndex(
    connection,
    "requests",
    "uq_requests_dorm_id",
    "UNIQUE KEY uq_requests_dorm_id (dorm_id, id)"
  );
  await ensureIndex(
    connection,
    "system_settings",
    "uq_system_settings_dorm",
    "UNIQUE KEY uq_system_settings_dorm (dorm_id)"
  );
  await ensureIndex(
    connection,
    "notifications",
    "idx_notifications_dorm_user_read_created",
    "KEY idx_notifications_dorm_user_read_created (dorm_id, user_id, is_read, created_at)"
  );
  await ensureIndex(
    connection,
    "requests",
    "idx_requests_dorm_status_priority_created",
    "KEY idx_requests_dorm_status_priority_created (dorm_id, status, priority, created_at)"
  );

  const [categoryRows] = await connection.execute(
    "SELECT COUNT(*) AS total FROM problem_categories WHERE dorm_id = ?",
    [demoDormId]
  );
  if (Number(categoryRows[0].total) === 0) {
    await connection.execute(
      `INSERT INTO problem_categories
         (dorm_id, category_key, label_en, label_km, is_active, is_builtin, sort_order)
       SELECT ?, category_key, label_en, label_km, is_active, is_builtin, sort_order
       FROM (
         SELECT 'plumbing' AS category_key, 'Plumbing' AS label_en, 'ប្រព័ន្ធទឹក' AS label_km, 1 AS is_active, 1 AS is_builtin, 1 AS sort_order
         UNION ALL SELECT 'electrical', 'Electrical', 'ប្រព័ន្ធអគ្គិសនី', 1, 1, 2
         UNION ALL SELECT 'furniture', 'Furniture', 'គ្រឿងសង្ហារិម', 1, 1, 3
         UNION ALL SELECT 'appliances', 'Appliances', 'ឧបករណ៍ប្រើប្រាស់', 1, 1, 4
         UNION ALL SELECT 'doors_locks', 'Doors & locks', 'ទ្វារ និងសោ', 1, 1, 5
         UNION ALL SELECT 'internet_wifi', 'Internet & Wi-Fi', 'អ៊ីនធឺណិត និង Wi-Fi', 1, 1, 6
         UNION ALL SELECT 'heating_air_conditioning', 'Heating & air conditioning', 'កម្តៅ និងម៉ាស៊ីនត្រជាក់', 1, 1, 7
         UNION ALL SELECT 'other', 'Other', 'ផ្សេងៗ', 1, 1, 8
       ) built_in_categories`,
      [demoDormId]
    );
  }

  for (const [tableName, constraintName, definition] of [
    ["users", "fk_users_dorm", "FOREIGN KEY (dorm_id) REFERENCES dorms (id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["problem_categories", "fk_problem_categories_dorm", "FOREIGN KEY (dorm_id) REFERENCES dorms (id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["system_settings", "fk_system_settings_dorm", "FOREIGN KEY (dorm_id) REFERENCES dorms (id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["requests", "fk_requests_dorm", "FOREIGN KEY (dorm_id) REFERENCES dorms (id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["requests", "fk_requests_student_dorm", "FOREIGN KEY (dorm_id, student_id) REFERENCES users (dorm_id, id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["requests", "fk_requests_technician_dorm", "FOREIGN KEY (dorm_id, technician_id) REFERENCES users (dorm_id, id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["requests", "fk_requests_deleted_by_dorm", "FOREIGN KEY (dorm_id, deleted_by) REFERENCES users (dorm_id, id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["requests", "fk_requests_problem_category_dorm", "FOREIGN KEY (dorm_id, problem_type) REFERENCES problem_categories (dorm_id, category_key) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["notifications", "fk_notifications_dorm", "FOREIGN KEY (dorm_id) REFERENCES dorms (id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["notifications", "fk_notifications_user_dorm", "FOREIGN KEY (dorm_id, user_id) REFERENCES users (dorm_id, id) ON UPDATE CASCADE ON DELETE RESTRICT"],
    ["notifications", "fk_notifications_request_dorm", "FOREIGN KEY (dorm_id, request_id) REFERENCES requests (dorm_id, id) ON UPDATE CASCADE ON DELETE RESTRICT"]
  ]) {
    await ensureForeignKey(connection, tableName, constraintName, definition);
  }
}

module.exports = { migrateTenancy };
