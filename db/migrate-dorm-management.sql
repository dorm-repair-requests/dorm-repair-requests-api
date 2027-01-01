CREATE TABLE IF NOT EXISTS problem_categories (
  category_key VARCHAR(50) NOT NULL,
  label_en VARCHAR(80) NOT NULL,
  label_km VARCHAR(80) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_builtin TINYINT(1) NOT NULL DEFAULT 0,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (category_key),
  CONSTRAINT chk_problem_categories_active CHECK (is_active IN (0, 1)),
  CONSTRAINT chk_problem_categories_builtin CHECK (is_builtin IN (0, 1))
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
  id TINYINT UNSIGNED NOT NULL DEFAULT 1,
  dorm_name VARCHAR(100) NOT NULL DEFAULT 'DormFix',
  contact_email VARCHAR(254) NULL,
  contact_phone VARCHAR(30) NULL,
  default_language ENUM('en', 'km') NOT NULL DEFAULT 'en',
  student_edit_until ENUM('Never', 'Submitted', 'Assigned', 'In progress', 'Done') NOT NULL DEFAULT 'In progress',
  student_delete_until ENUM('Never', 'Submitted', 'Assigned', 'In progress', 'Done') NOT NULL DEFAULT 'Submitted',
  notifications_enabled TINYINT(1) NOT NULL DEFAULT 1,
  photo_max_count TINYINT UNSIGNED NOT NULL DEFAULT 5,
  photo_max_size_mb TINYINT UNSIGNED NOT NULL DEFAULT 5,
  PRIMARY KEY (id),
  CONSTRAINT chk_system_settings_singleton CHECK (id = 1),
  CONSTRAINT chk_system_settings_notifications CHECK (notifications_enabled IN (0, 1)),
  CONSTRAINT chk_system_settings_photo_count CHECK (photo_max_count BETWEEN 1 AND 5),
  CONSTRAINT chk_system_settings_photo_size CHECK (photo_max_size_mb BETWEEN 1 AND 5)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
