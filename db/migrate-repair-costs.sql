CREATE TABLE IF NOT EXISTS request_assignment_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id INT UNSIGNED NOT NULL,
  technician_id INT UNSIGNED NOT NULL,
  assigned_by INT UNSIGNED NOT NULL,
  estimated_time DATETIME NULL,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_request_assignment_history_request_assigned (request_id, assigned_at, id),
  CONSTRAINT fk_request_assignment_history_request
    FOREIGN KEY (request_id) REFERENCES requests (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_request_assignment_history_technician
    FOREIGN KEY (technician_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_request_assignment_history_manager
    FOREIGN KEY (assigned_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_cost_reports (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id INT UNSIGNED NOT NULL,
  revision INT UNSIGNED NOT NULL,
  currency ENUM('KHR', 'USD') NOT NULL,
  labor_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  notes VARCHAR(1000) NULL,
  supersedes_id INT UNSIGNED NULL,
  submitted_by INT UNSIGNED NOT NULL,
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_request_cost_report_revision (request_id, revision),
  UNIQUE KEY uq_request_cost_report_supersedes (supersedes_id),
  KEY idx_request_cost_reports_request_submitted (request_id, submitted_at, id),
  CONSTRAINT fk_request_cost_reports_request
    FOREIGN KEY (request_id) REFERENCES requests (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_request_cost_reports_previous
    FOREIGN KEY (supersedes_id) REFERENCES request_cost_reports (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_request_cost_reports_submitter
    FOREIGN KEY (submitted_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_request_cost_reports_labor CHECK (labor_amount >= 0)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_cost_report_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  cost_report_id INT UNSIGNED NOT NULL,
  item_name VARCHAR(150) NOT NULL,
  quantity DECIMAL(10, 2) NOT NULL,
  unit_cost DECIMAL(12, 2) NOT NULL,
  line_total DECIMAL(14, 2) GENERATED ALWAYS AS (quantity * unit_cost) STORED,
  PRIMARY KEY (id),
  KEY idx_request_cost_items_report (cost_report_id, id),
  CONSTRAINT fk_request_cost_items_report
    FOREIGN KEY (cost_report_id) REFERENCES request_cost_reports (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_request_cost_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_request_cost_items_unit_cost CHECK (unit_cost >= 0)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_cost_reviews (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  cost_report_id INT UNSIGNED NOT NULL,
  decision ENUM('approved', 'changes_requested') NOT NULL,
  reviewed_by INT UNSIGNED NOT NULL,
  note VARCHAR(1000) NULL,
  reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_request_cost_review_report (cost_report_id),
  KEY idx_request_cost_reviews_manager (reviewed_by, reviewed_at),
  CONSTRAINT fk_request_cost_reviews_report
    FOREIGN KEY (cost_report_id) REFERENCES request_cost_reports (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_request_cost_reviews_manager
    FOREIGN KEY (reviewed_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
