CREATE TABLE IF NOT EXISTS request_edit_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id INT UNSIGNED NOT NULL,
  edited_by INT UNSIGNED NOT NULL,
  edited_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_request_edit_history_request_edited (request_id, edited_at),
  CONSTRAINT fk_request_edit_history_request
    FOREIGN KEY (request_id) REFERENCES requests (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_request_edit_history_user
    FOREIGN KEY (edited_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

ALTER TABLE notifications
  MODIFY type ENUM(
    'assigned',
    'status_changed',
    'reopened',
    'new_message',
    'request_edited'
  ) NOT NULL;
