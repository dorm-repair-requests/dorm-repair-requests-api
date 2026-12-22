require("dotenv").config();

const bcrypt = require("bcrypt");
const mysql = require("mysql2/promise");

const DEMO_PASSWORD = "Password123!";

function utcDateTime(offsetMinutes = 0) {
  const date = new Date(Date.now() - offsetMinutes * 60 * 1000);
  return date.toISOString().slice(0, 19).replace("T", " ");
}

async function seed() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "dormfix",
    multipleStatements: false
  });

  try {
    await connection.query("SELECT 1 FROM users LIMIT 1");

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    await connection.beginTransaction();

    await connection.query("DELETE FROM notifications");
    await connection.query("DELETE FROM messages");
    await connection.query("DELETE FROM status_history");
    await connection.query("DELETE FROM requests");
    await connection.query("DELETE FROM users");

    await connection.query(
      `INSERT INTO users
       (id, name, login, password_hash, role, room_number)
       VALUES
       (?, ?, ?, ?, 'manager', NULL),
       (?, ?, ?, ?, 'technician', NULL),
       (?, ?, ?, ?, 'technician', NULL),
       (?, ?, ?, ?, 'student', ?),
       (?, ?, ?, ?, 'student', ?),
       (?, ?, ?, ?, 'student', ?)`,
      [
        1, "Dorm Manager", "manager", passwordHash,
        8, "Chea Vuthy", "technician1", passwordHash,
        9, "Heng Sovann", "technician2", passwordHash,
        3, "Sok Dara", "student1", passwordHash, "B-204",
        4, "Sophea Lim", "student2", passwordHash, "A-105",
        5, "Piseth Kim", "student3", passwordHash, "C-301"
      ]
    );

    await connection.query(
      `INSERT INTO requests
       (id, student_id, room_number, problem_type, description, photo_path, priority, status,
        technician_id, estimated_time, confirmed_by_student, rating, created_at, updated_at)
       VALUES
       (?, ?, ?, ?, ?, NULL, 'normal', 'Submitted', NULL, NULL, 0, NULL, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'urgent', 'Assigned', ?, ?, 0, NULL, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'normal', 'In progress', ?, ?, 0, NULL, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'urgent', 'Done', ?, ?, 1, 5, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'urgent', 'Submitted', NULL, NULL, 0, NULL, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'normal', 'Assigned', ?, ?, 0, NULL, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'urgent', 'In progress', ?, ?, 0, NULL, ?, ?),
       (?, ?, ?, ?, ?, NULL, 'normal', 'Done', ?, ?, 1, 4, ?, ?)`,
      [
        1, 3, "B-204", "plumbing", "Kitchen sink is leaking and the drain is blocked.", utcDateTime(7 * 24 * 60), utcDateTime(7 * 24 * 60),
        2, 3, "B-204", "electrical", "Ceiling light flickers when switched on.", 8, utcDateTime(2 * 24 * 60), utcDateTime(6 * 24 * 60), utcDateTime(6 * 24 * 60),
        3, 4, "A-105", "plumbing", "Bathroom shower has very low water pressure.", 8, utcDateTime(26 * 60), utcDateTime(5 * 24 * 60), utcDateTime(60),
        4, 4, "A-105", "electrical", "Wall outlet is not supplying power.", 8, utcDateTime(24 * 60), utcDateTime(4 * 24 * 60), utcDateTime(3 * 24 * 60),
        5, 5, "C-301", "plumbing", "Toilet does not flush properly.", utcDateTime(3 * 24 * 60), utcDateTime(3 * 24 * 60),
        6, 5, "C-301", "electrical", "Room switch has damaged wiring.", 9, utcDateTime(48 * 60), utcDateTime(2 * 24 * 60), utcDateTime(2 * 24 * 60),
        7, 3, "B-204", "electrical", "Air conditioner stops repeatedly during operation.", 9, utcDateTime(30 * 60), utcDateTime(24 * 60), utcDateTime(30),
        8, 5, "C-301", "plumbing", "Bathroom faucet is leaking continuously.", 9, utcDateTime(12 * 60), utcDateTime(8 * 24 * 60), utcDateTime(7 * 24 * 60)
      ]
    );

    await connection.query(
      `INSERT INTO status_history
       (request_id, old_status, status, changed_by, changed_at, note)
       VALUES
       (1, NULL, 'Submitted', 3, ?, NULL),
       (2, NULL, 'Submitted', 3, ?, NULL),
       (2, 'Submitted', 'Assigned', 1, ?, NULL),
       (3, NULL, 'Submitted', 4, ?, NULL),
       (3, 'Submitted', 'Assigned', 1, ?, NULL),
       (3, 'Assigned', 'In progress', 8, ?, NULL),
       (4, NULL, 'Submitted', 4, ?, NULL),
       (4, 'Submitted', 'Assigned', 1, ?, NULL),
       (4, 'Assigned', 'In progress', 8, ?, NULL),
       (4, 'In progress', 'Done', 8, ?, NULL),
       (5, NULL, 'Submitted', 5, ?, NULL),
       (6, NULL, 'Submitted', 5, ?, NULL),
       (6, 'Submitted', 'Assigned', 1, ?, NULL),
       (7, NULL, 'Submitted', 3, ?, NULL),
       (7, 'Submitted', 'Assigned', 1, ?, NULL),
       (7, 'Assigned', 'In progress', 9, ?, NULL),
       (8, NULL, 'Submitted', 5, ?, NULL),
       (8, 'Submitted', 'Assigned', 1, ?, NULL),
       (8, 'Assigned', 'In progress', 9, ?, NULL),
       (8, 'In progress', 'Done', 9, ?, NULL)`,
      [
        utcDateTime(7 * 24 * 60),
        utcDateTime(6 * 24 * 60), utcDateTime(6 * 24 * 60 - 60),
        utcDateTime(5 * 24 * 60), utcDateTime(5 * 24 * 60 - 60), utcDateTime(4 * 24 * 60),
        utcDateTime(4 * 24 * 60), utcDateTime(4 * 24 * 60 - 60), utcDateTime(3 * 24 * 60), utcDateTime(3 * 24 * 60 - 60),
        utcDateTime(3 * 24 * 60),
        utcDateTime(2 * 24 * 60), utcDateTime(2 * 24 * 60 - 60),
        utcDateTime(24 * 60), utcDateTime(23 * 60), utcDateTime(60),
        utcDateTime(8 * 24 * 60), utcDateTime(8 * 24 * 60 - 60), utcDateTime(7 * 24 * 60), utcDateTime(7 * 24 * 60 - 60)
      ]
    );

    await connection.query("ALTER TABLE users AUTO_INCREMENT = 10");
    await connection.query("ALTER TABLE requests AUTO_INCREMENT = 9");
    await connection.query("ALTER TABLE status_history AUTO_INCREMENT = 21");

    await connection.commit();
    console.log(`Seed complete. Demo password for all accounts: ${DEMO_PASSWORD}`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.end();
  }
}

seed().catch(error => {
  console.error("Seed failed:", error.message);
  process.exit(1);
});
