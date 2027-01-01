async function listColumns(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT COLUMN_NAME, COLUMN_TYPE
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

async function ensureColumn(connection, tableName, columnName, definition) {
  const columns = await listColumns(connection, tableName);
  if (!columns.some((column) => column.COLUMN_NAME === columnName)) {
    await connection.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`
    );
  }
}

async function migrateSaasPhase2(connection) {
  await ensureColumn(connection, "users", "email", "VARCHAR(254) NULL");
  await ensureColumn(connection, "users", "email_verified_at", "DATETIME NULL");
  await ensureColumn(connection, "subscriptions", "downgrade_plan_id", "INT UNSIGNED NULL");
  await ensureColumn(connection, "subscriptions", "downgrade_months", "SMALLINT UNSIGNED NULL");
  await ensureColumn(connection, "subscriptions", "downgrade_requested_at", "DATETIME NULL");
  await connection.query(
    `CREATE TABLE IF NOT EXISTS dorm_branding (
       dorm_id INT UNSIGNED NOT NULL,
       brand_name VARCHAR(100) NOT NULL,
       logo_file VARCHAR(255) NULL,
       logo_mime_type ENUM('image/jpeg', 'image/png') NULL,
       background_file VARCHAR(255) NULL,
       background_mime_type ENUM('image/jpeg', 'image/png') NULL,
       primary_color CHAR(7) NOT NULL DEFAULT '#5B45F5',
       updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
       PRIMARY KEY (dorm_id),
       CONSTRAINT fk_dorm_branding_dorm
         FOREIGN KEY (dorm_id) REFERENCES dorms (id)
         ON UPDATE CASCADE ON DELETE CASCADE,
       CONSTRAINT chk_dorm_branding_color CHECK (primary_color REGEXP '^#[0-9A-Fa-f]{6}$'),
       CONSTRAINT chk_dorm_branding_logo CHECK (
         (logo_file IS NULL AND logo_mime_type IS NULL)
         OR (logo_file IS NOT NULL AND logo_mime_type IS NOT NULL)
       ),
       CONSTRAINT chk_dorm_branding_background CHECK (
         (background_file IS NULL AND background_mime_type IS NULL)
         OR (background_file IS NOT NULL AND background_mime_type IS NOT NULL)
       )
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  const userColumns = await listColumns(connection, "users");
  const loginColumn = userColumns.find((column) => column.COLUMN_NAME === "login");
  if (loginColumn && loginColumn.COLUMN_TYPE.toLowerCase() !== "varchar(254)") {
    await connection.query("ALTER TABLE users MODIFY login VARCHAR(254) NOT NULL");
  }
  if (!await hasIndex(connection, "users", "uq_users_email")) {
    await connection.query(
      "ALTER TABLE users ADD UNIQUE KEY uq_users_email (email)"
    );
  }

  await connection.query(
    `CREATE TABLE IF NOT EXISTS plans (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT,
       code VARCHAR(30) NOT NULL,
       name VARCHAR(60) NOT NULL,
       max_students INT UNSIGNED NOT NULL,
       max_technicians INT UNSIGNED NOT NULL,
       trial_days SMALLINT UNSIGNED NOT NULL DEFAULT 0,
       can_use_branding TINYINT(1) NOT NULL DEFAULT 1,
       can_custom_primary_color TINYINT(1) NOT NULL DEFAULT 0,
       can_use_cost_reports TINYINT(1) NOT NULL DEFAULT 0,
       can_export_csv TINYINT(1) NOT NULL DEFAULT 0,
       can_hide_powered_by TINYINT(1) NOT NULL DEFAULT 0,
       active TINYINT(1) NOT NULL DEFAULT 1,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       UNIQUE KEY uq_plans_code (code),
       KEY idx_plans_active_name (active, name),
       CONSTRAINT chk_plans_active CHECK (active IN (0, 1)),
       CONSTRAINT chk_plans_features CHECK (
         can_use_branding IN (0, 1)
         AND can_custom_primary_color IN (0, 1)
         AND can_use_cost_reports IN (0, 1)
         AND can_export_csv IN (0, 1)
         AND can_hide_powered_by IN (0, 1)
       )
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(
    `CREATE TABLE IF NOT EXISTS plan_prices (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT,
       plan_id INT UNSIGNED NOT NULL,
       months SMALLINT UNSIGNED NOT NULL,
       price_usd DECIMAL(10, 2) NOT NULL,
       active TINYINT(1) NOT NULL DEFAULT 1,
       PRIMARY KEY (id),
       UNIQUE KEY uq_plan_prices_period (plan_id, months),
       KEY idx_plan_prices_active (active, months),
       CONSTRAINT fk_plan_prices_plan
         FOREIGN KEY (plan_id) REFERENCES plans (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT chk_plan_prices_months CHECK (months IN (1, 12, 24)),
       CONSTRAINT chk_plan_prices_price CHECK (price_usd >= 0),
       CONSTRAINT chk_plan_prices_active CHECK (active IN (0, 1))
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(
    `CREATE TABLE IF NOT EXISTS subscriptions (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT,
       dorm_id INT UNSIGNED NOT NULL,
       plan_id INT UNSIGNED NOT NULL,
       months SMALLINT UNSIGNED NOT NULL,
       price_paid DECIMAL(10, 2) NOT NULL DEFAULT 0,
       state ENUM('pending_payment', 'trial', 'active', 'past_due', 'expired', 'cancelled')
         NOT NULL DEFAULT 'pending_payment',
       starts_at DATETIME NULL,
       ends_at DATETIME NULL,
       cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       KEY idx_subscriptions_dorm_state_end (dorm_id, state, ends_at),
       KEY idx_subscriptions_plan_state (plan_id, state),
       CONSTRAINT fk_subscriptions_dorm
         FOREIGN KEY (dorm_id) REFERENCES dorms (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT fk_subscriptions_plan
         FOREIGN KEY (plan_id) REFERENCES plans (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT chk_subscriptions_months CHECK (months IN (1, 12, 24)),
       CONSTRAINT chk_subscriptions_price CHECK (price_paid >= 0),
       CONSTRAINT chk_subscriptions_cancel CHECK (cancel_at_period_end IN (0, 1)),
       CONSTRAINT chk_subscriptions_dates CHECK (
         (state = 'pending_payment' AND starts_at IS NULL AND ends_at IS NULL)
         OR (state <> 'pending_payment' AND starts_at IS NOT NULL AND ends_at IS NOT NULL)
       )
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(
    `CREATE TABLE IF NOT EXISTS email_tokens (
       id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
       user_id INT UNSIGNED NOT NULL,
       type ENUM('verify', 'reset') NOT NULL,
       token_hash CHAR(64) NOT NULL,
       expires_at DATETIME NOT NULL,
       used_at DATETIME NULL,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       UNIQUE KEY uq_email_tokens_hash (token_hash),
       KEY idx_email_tokens_user_type_used (user_id, type, used_at),
       KEY idx_email_tokens_expiry (expires_at),
       CONSTRAINT fk_email_tokens_user
         FOREIGN KEY (user_id) REFERENCES users (id)
         ON UPDATE CASCADE ON DELETE RESTRICT
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );

  const plans = [
    ["free_trial", "Free trial", 20, 2, 14, 1, 0, 1, 0, 0],
    ["starter", "Starter", 50, 3, 0, 1, 0, 0, 0, 0],
    ["pro", "Pro", 200, 10, 0, 1, 1, 1, 1, 0],
    ["business", "Business", 1000, 30, 0, 1, 1, 1, 1, 1]
  ];
  for (const plan of plans) {
    await connection.execute(
      `INSERT IGNORE INTO plans (
         code, name, max_students, max_technicians, trial_days, can_use_branding,
         can_custom_primary_color, can_use_cost_reports, can_export_csv,
         can_hide_powered_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      plan
    );
  }

  const prices = {
    free_trial: [[1, 0]],
    starter: [[1, 9], [12, 90], [24, 162]],
    pro: [[1, 19], [12, 190], [24, 342]],
    business: [[1, 39], [12, 390], [24, 702]]
  };
  for (const [code, periods] of Object.entries(prices)) {
    const [planRows] = await connection.execute(
      "SELECT id FROM plans WHERE code = ? LIMIT 1",
      [code]
    );
    if (!planRows[0]) {
      throw new Error(`Plan ${code} could not be initialized.`);
    }
    for (const [months, price] of periods) {
      await connection.execute(
        `INSERT IGNORE INTO plan_prices (plan_id, months, price_usd)
         VALUES (?, ?, ?)`,
        [planRows[0].id, months, price]
      );
    }
  }
}

module.exports = { migrateSaasPhase2 };
