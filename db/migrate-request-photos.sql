CREATE TABLE IF NOT EXISTS request_photos (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_id INT UNSIGNED NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type ENUM('image/jpeg', 'image/png') NOT NULL,
  sort_order TINYINT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_request_photos_order (request_id, sort_order),
  UNIQUE KEY uq_request_photos_name (request_id, file_name),
  CONSTRAINT fk_request_photos_request
    FOREIGN KEY (request_id) REFERENCES requests (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_request_photos_order CHECK (sort_order BETWEEN 1 AND 5)
) ENGINE=InnoDB
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

INSERT INTO request_photos (request_id, file_name, mime_type, sort_order)
SELECT
  r.id,
  SUBSTRING_INDEX(REPLACE(r.photo_path, CHAR(92), '/'), '/', -1),
  CASE
    WHEN LOWER(r.photo_path) LIKE '%.png' THEN 'image/png'
    ELSE 'image/jpeg'
  END,
  1
FROM requests r
WHERE r.photo_path IS NOT NULL
  AND TRIM(r.photo_path) <> ''
  AND NOT EXISTS (
    SELECT 1
    FROM request_photos p
    WHERE p.request_id = r.id AND p.sort_order = 1
  );
