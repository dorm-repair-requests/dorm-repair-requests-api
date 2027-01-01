async function migrateSaasPhase2Payments(connection) {
  await connection.query(
    `CREATE TABLE IF NOT EXISTS platform_admins (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT,
       name VARCHAR(100) NOT NULL,
       email VARCHAR(254) NOT NULL,
       password_hash VARCHAR(255) NOT NULL,
       is_active TINYINT(1) NOT NULL DEFAULT 1,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       UNIQUE KEY uq_platform_admins_email (email),
       KEY idx_platform_admins_active (is_active),
       CONSTRAINT chk_platform_admins_active CHECK (is_active IN (0, 1))
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(
    `CREATE TABLE IF NOT EXISTS payments (
       id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
       dorm_id INT UNSIGNED NOT NULL,
       subscription_id INT UNSIGNED NOT NULL,
       previous_subscription_id INT UNSIGNED NULL,
       plan_id INT UNSIGNED NOT NULL,
       intent ENUM('new', 'renewal', 'upgrade') NOT NULL,
       months SMALLINT UNSIGNED NOT NULL,
       amount DECIMAL(10, 2) NOT NULL,
       credit_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
       method ENUM('khqr') NOT NULL DEFAULT 'khqr',
       receipt_file VARCHAR(255) NULL,
       receipt_mime_type ENUM('image/jpeg', 'image/png') NULL,
       status ENUM('awaiting_receipt', 'pending_review', 'approved', 'rejected')
         NOT NULL DEFAULT 'awaiting_receipt',
       reject_reason VARCHAR(500) NULL,
       reviewed_by INT UNSIGNED NULL,
       reviewed_at DATETIME NULL,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       KEY idx_payments_dorm_created (dorm_id, created_at, id),
       KEY idx_payments_review_status (status, created_at, id),
       KEY idx_payments_subscription (subscription_id, status),
       CONSTRAINT fk_payments_dorm
         FOREIGN KEY (dorm_id) REFERENCES dorms (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT fk_payments_subscription
         FOREIGN KEY (subscription_id) REFERENCES subscriptions (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT fk_payments_previous_subscription
         FOREIGN KEY (previous_subscription_id) REFERENCES subscriptions (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT fk_payments_plan
         FOREIGN KEY (plan_id) REFERENCES plans (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT fk_payments_reviewed_by
         FOREIGN KEY (reviewed_by) REFERENCES platform_admins (id)
         ON UPDATE CASCADE ON DELETE RESTRICT,
       CONSTRAINT chk_payments_months CHECK (months IN (1, 12, 24)),
       CONSTRAINT chk_payments_amount CHECK (amount > 0 AND credit_amount >= 0),
       CONSTRAINT chk_payments_receipt CHECK (
         (receipt_file IS NULL AND receipt_mime_type IS NULL)
         OR (receipt_file IS NOT NULL AND receipt_mime_type IS NOT NULL)
       ),
       CONSTRAINT chk_payments_review CHECK (
         (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
         OR (status IN ('awaiting_receipt', 'pending_review') AND reviewed_by IS NULL AND reviewed_at IS NULL)
       )
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await connection.query(
    `CREATE TABLE IF NOT EXISTS subscription_email_events (
       id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
       subscription_id INT UNSIGNED NOT NULL,
       event_type ENUM('reminder_30', 'reminder_7', 'reminder_1', 'expired') NOT NULL,
       created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (id),
       UNIQUE KEY uq_subscription_email_event (subscription_id, event_type),
       CONSTRAINT fk_subscription_email_events_subscription
         FOREIGN KEY (subscription_id) REFERENCES subscriptions (id)
         ON UPDATE CASCADE ON DELETE RESTRICT
     ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
}

module.exports = { migrateSaasPhase2Payments };
