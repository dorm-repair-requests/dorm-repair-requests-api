CREATE DATABASE IF NOT EXISTS dormfix
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE dormfix;

SET FOREIGN_KEY_CHECKS = 0;

DROP TRIGGER IF EXISTS trg_requests_validate_before_insert;
DROP TRIGGER IF EXISTS trg_requests_validate_before_update;
DROP TRIGGER IF EXISTS trg_users_prevent_technician_role_change;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS status_history;
DROP TABLE IF EXISTS requests;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  login VARCHAR(50) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('student', 'manager', 'technician') NOT NULL,
  room_number VARCHAR(20) NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_login (login),
  CONSTRAINT chk_users_room_number CHECK (
    (role = 'student' AND room_number IS NOT NULL AND CHAR_LENGTH(TRIM(room_number)) > 0)
    OR
    (role <> 'student' AND room_number IS NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id INT UNSIGNED NOT NULL,
  room_number VARCHAR(20) NOT NULL,
  problem_type ENUM('plumbing', 'electrical') NOT NULL,
  description TEXT NOT NULL,
  photo_path VARCHAR(255) NULL,
  priority ENUM('normal', 'urgent') NOT NULL DEFAULT 'normal',
  status ENUM('Submitted', 'Assigned', 'In progress', 'Done') NOT NULL DEFAULT 'Submitted',
  technician_id INT UNSIGNED NULL,
  estimated_time DATETIME NULL,
  confirmed_by_student TINYINT(1) NOT NULL DEFAULT 0,
  rating TINYINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()) ON UPDATE UTC_TIMESTAMP(),
  PRIMARY KEY (id),
  CONSTRAINT fk_requests_student FOREIGN KEY (student_id)
    REFERENCES users (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_requests_technician FOREIGN KEY (technician_id)
    REFERENCES users (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT chk_requests_room_number CHECK (CHAR_LENGTH(TRIM(room_number)) > 0),
  CONSTRAINT chk_requests_description_length CHECK (
    CHAR_LENGTH(TRIM(description)) BETWEEN 5 AND 1000
  ),
  CONSTRAINT chk_requests_confirmed_by_student CHECK (confirmed_by_student IN (0, 1)),
  CONSTRAINT chk_requests_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  KEY idx_requests_student_created (student_id, created_at),
  KEY idx_requests_status_priority_created (status, priority, created_at),
  KEY idx_requests_technician_status (technician_id, status),
  KEY idx_requests_room_number (room_number),
  KEY idx_requests_problem_type (problem_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE status_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id INT UNSIGNED NOT NULL,
  old_status ENUM('Submitted', 'Assigned', 'In progress', 'Done') NULL,
  status ENUM('Submitted', 'Assigned', 'In progress', 'Done') NOT NULL,
  changed_by INT UNSIGNED NOT NULL,
  changed_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  note VARCHAR(500) NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_status_history_request FOREIGN KEY (request_id)
    REFERENCES requests (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_status_history_changed_by FOREIGN KEY (changed_by)
    REFERENCES users (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  KEY idx_status_history_request_changed (request_id, changed_at),
  KEY idx_status_history_changed_by (changed_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE messages (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id INT UNSIGNED NOT NULL,
  sender_id INT UNSIGNED NOT NULL,
  text VARCHAR(500) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (id),
  CONSTRAINT fk_messages_request FOREIGN KEY (request_id)
    REFERENCES requests (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id)
    REFERENCES users (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT chk_messages_text CHECK (
    CHAR_LENGTH(TRIM(text)) BETWEEN 1 AND 500
  ),
  KEY idx_messages_request_id (request_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  request_id INT UNSIGNED NOT NULL,
  type ENUM('assigned', 'status_changed', 'reopened', 'new_message') NOT NULL,
  text VARCHAR(255) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
    REFERENCES users (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT fk_notifications_request FOREIGN KEY (request_id)
    REFERENCES requests (id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT,
  CONSTRAINT chk_notifications_is_read CHECK (is_read IN (0, 1)),
  CONSTRAINT chk_notifications_text CHECK (CHAR_LENGTH(TRIM(text)) > 0),
  KEY idx_notifications_user_read_created (user_id, is_read, created_at),
  KEY idx_notifications_request (request_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$

CREATE TRIGGER trg_requests_validate_before_insert
BEFORE INSERT ON requests
FOR EACH ROW
BEGIN
  IF NEW.technician_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM users
    WHERE id = NEW.technician_id AND role = 'technician'
  ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'technician_id must reference a technician';
  END IF;

  IF NEW.status = 'Submitted' AND NEW.technician_id IS NOT NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'A Submitted request cannot have a technician';
  END IF;

  IF NEW.status <> 'Submitted' AND NEW.technician_id IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Assigned, in-progress, and done requests require a technician';
  END IF;

  IF NEW.status <> 'Submitted' AND NEW.estimated_time IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Assigned, in-progress, and done requests require estimated_time';
  END IF;
END$$

CREATE TRIGGER trg_requests_validate_before_update
BEFORE UPDATE ON requests
FOR EACH ROW
BEGIN
  IF NEW.technician_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM users
    WHERE id = NEW.technician_id AND role = 'technician'
  ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'technician_id must reference a technician';
  END IF;

  IF NEW.status = 'Submitted' AND NEW.technician_id IS NOT NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'A Submitted request cannot have a technician';
  END IF;

  IF NEW.status <> 'Submitted' AND NEW.technician_id IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Assigned, in-progress, and done requests require a technician';
  END IF;

  IF NEW.status <> 'Submitted' AND NEW.estimated_time IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Assigned, in-progress, and done requests require estimated_time';
  END IF;
END$$

CREATE TRIGGER trg_users_prevent_technician_role_change
BEFORE UPDATE ON users
FOR EACH ROW
BEGIN
  IF OLD.role = 'technician'
     AND NEW.role <> 'technician'
     AND EXISTS (
       SELECT 1 FROM requests
       WHERE technician_id = OLD.id
     ) THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Cannot remove technician role while requests are assigned';
  END IF;
END$$

DELIMITER ;
