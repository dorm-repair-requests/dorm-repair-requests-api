const bcrypt = require("bcryptjs");
const db = require("../src/config/db");

const DEMO_PASSWORD = "DormFix123!";

function formatUtc(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function offsetDate(days, minutes) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000 + minutes * 60 * 1000);
}

function requestCode(id) {
  return `DF-${String(id).padStart(4, "0")}`;
}

const demoUsers = [
  { login: "manager01", name: "Dorm Manager", role: "manager", roomNumber: null },
  { login: "tech01", name: "Chea Vuthy", role: "technician", roomNumber: null },
  { login: "tech02", name: "Heng Sovann", role: "technician", roomNumber: null },
  { login: "student01", name: "Sok Dara", role: "student", roomNumber: "B-204" },
  { login: "student02", name: "Maly Sopheak", role: "student", roomNumber: "A-103" },
  { login: "student03", name: "Chan Rithy", role: "student", roomNumber: "C-312" }
];

const demoRequests = [
  {
    student: "student01", problemType: "plumbing", priority: "normal", status: "Submitted",
    description: "The bathroom sink tap keeps dripping even when it is fully closed.",
    history: ["Submitted"]
  },
  {
    student: "student02", problemType: "electrical", priority: "urgent", status: "Submitted",
    description: "The light above my desk sparks when I turn the switch on.",
    history: ["Submitted"]
  },
  {
    student: "student03", problemType: "furniture", priority: "normal", status: "Assigned",
    technician: "tech01", description: "One leg of the desk chair is loose and wobbles.",
    history: ["Submitted", "Assigned"]
  },
  {
    student: "student01", problemType: "appliances", priority: "urgent", status: "Assigned",
    technician: "tech02", description: "The mini fridge is running but is not keeping food cold.",
    history: ["Submitted", "Assigned"]
  },
  {
    student: "student02", problemType: "doors_locks", priority: "normal", status: "Assigned",
    technician: "tech01", description: "The door lock sticks and is difficult to turn with the key.",
    history: ["Submitted", "Assigned"]
  },
  {
    student: "student03", problemType: "internet_wifi", priority: "urgent", status: "In progress",
    technician: "tech02", description: "The Wi-Fi connection drops repeatedly in my room.",
    history: ["Submitted", "Assigned", "In progress"]
  },
  {
    student: "student01", problemType: "heating_air_conditioning", priority: "normal", status: "In progress",
    technician: "tech01", description: "The air conditioner runs but does not cool the room consistently.",
    history: ["Submitted", "Assigned", "In progress"]
  },
  {
    student: "student02", problemType: "other", priority: "urgent", status: "Done",
    technician: "tech01", confirmed: true, rating: 5,
    description: "A section of wall plaster near the window is coming loose.",
    history: ["Submitted", "Assigned", "In progress", "Done"]
  },
  {
    student: "student03", problemType: "electrical", priority: "normal", status: "Done",
    technician: "tech02", confirmed: true, rating: 4,
    description: "The bedside reading light had a broken switch.",
    history: ["Submitted", "Assigned", "In progress", "Done"]
  },
  {
    student: "student01", problemType: "plumbing", priority: "urgent", status: "Assigned",
    technician: "tech02", description: "The repaired shower pipe has started leaking again.",
    history: ["Submitted", "Assigned", "In progress", "Done", "Assigned"],
    reopenReason: "The leak came back this morning after the repair."
  }
];

async function insertNotification(connection, dormId, userId, requestId, type, text, createdAt) {
  await connection.execute(
    `INSERT INTO notifications (dorm_id, user_id, request_id, type, text, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [dormId, userId, requestId, type, text, createdAt]
  );
}

async function seedDemoData() {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    const [dormRows] = await connection.execute(
      "SELECT id FROM dorms WHERE slug = 'demo-dorm' LIMIT 1"
    );
    if (!dormRows[0]) {
      throw new Error("Run the database migration before seeding the Demo Dorm.");
    }
    const dormId = dormRows[0].id;

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    for (const user of demoUsers) {
      await connection.execute(
        `INSERT INTO users (dorm_id, name, login, password_hash, role, room_number)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name = VALUES(name),
           password_hash = VALUES(password_hash),
           role = VALUES(role),
           room_number = VALUES(room_number)`,
        [dormId, user.name, user.login, passwordHash, user.role, user.roomNumber]
      );
    }

    const [userRows] = await connection.execute(
      `SELECT id, login, name, role, room_number
       FROM users
       WHERE dorm_id = ? AND login IN (?, ?, ?, ?, ?, ?)`,
      [dormId, ...demoUsers.map((user) => user.login)]
    );
    const users = new Map(userRows.map((user) => [user.login, user]));
    const [requestCountRows] = await connection.execute(
      "SELECT COUNT(*) AS count FROM requests WHERE dorm_id = ?",
      [dormId]
    );
    const requestsExist = Number(requestCountRows[0].count) > 0;

    if (requestsExist) {
      await connection.commit();
      console.log("Demo accounts are ready; existing requests were left unchanged.");
      return;
    }

    const manager = users.get("manager01");

    for (let index = 0; index < demoRequests.length; index += 1) {
      const request = demoRequests[index];
      const student = users.get(request.student);
      const technician = request.technician ? users.get(request.technician) : null;
      const createdAt = offsetDate(9 - index, -index * 17);
      const estimate = technician ? new Date(Date.now() + (index + 2) * 60 * 60 * 1000) : null;
      const [insertResult] = await connection.execute(
        `INSERT INTO requests (
           dorm_id, student_id, room_number, problem_type, description, priority, status,
           technician_id, estimated_time, confirmed_by_student, rating, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dormId,
          student.id,
          student.room_number,
          request.problemType,
          request.description,
          request.priority,
          request.status,
          technician ? technician.id : null,
          estimate ? formatUtc(estimate) : null,
          request.confirmed ? 1 : 0,
          request.rating || null,
          formatUtc(createdAt),
          formatUtc(new Date(createdAt.getTime() + 60 * 60 * 1000))
        ]
      );
      const requestId = insertResult.insertId;
      const code = requestCode(requestId);
      let previousStatus = null;

      for (let historyIndex = 0; historyIndex < request.history.length; historyIndex += 1) {
        const status = request.history[historyIndex];
        const isFirst = historyIndex === 0;
        const isReopen = status === "Assigned" && previousStatus === "Done";
        const changedBy = isFirst || isReopen
          ? student
          : status === "Assigned"
            ? manager
            : technician;
        const changedAt = formatUtc(new Date(createdAt.getTime() + historyIndex * 45 * 60 * 1000));
        const note = isReopen ? request.reopenReason : null;

        await connection.execute(
          `INSERT INTO status_history (request_id, old_status, status, changed_by, changed_at, note)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [requestId, previousStatus, status, changedBy.id, changedAt, note]
        );

        if (status === "Assigned" && !isReopen) {
          await insertNotification(
            connection,
            dormId,
            student.id,
            requestId,
            "assigned",
            `Your request ${code} was assigned to ${technician.name}.`,
            changedAt
          );
          await insertNotification(
            connection,
            dormId,
            technician.id,
            requestId,
            "assigned",
            `Request ${code} was assigned to you.`,
            changedAt
          );
        } else if (status !== "Submitted") {
          await insertNotification(
            connection,
            dormId,
            student.id,
            requestId,
            isReopen ? "reopened" : "status_changed",
            isReopen
              ? `Your request ${code} was reopened.`
              : `Your request ${code} is now ${status}.`,
            changedAt
          );
        }

        if (isReopen) {
          await insertNotification(
            connection,
            dormId,
            manager.id,
            requestId,
            "reopened",
            `Request ${code} was reopened by the student.`,
            changedAt
          );
          await insertNotification(
            connection,
            dormId,
            technician.id,
            requestId,
            "reopened",
            `Request ${code} was reopened and assigned to you again.`,
            changedAt
          );
        }

        previousStatus = status;
      }

      const messageAt = formatUtc(new Date(createdAt.getTime() + 20 * 60 * 1000));
      const studentMessage = request.reopenReason
        ? request.reopenReason
        : "I have added this repair request. Please let me know when someone can take a look.";
      await connection.execute(
        "INSERT INTO messages (request_id, sender_id, text, created_at) VALUES (?, ?, ?, ?)",
        [requestId, student.id, studentMessage, messageAt]
      );
      await insertNotification(
        connection,
        dormId,
        manager.id,
        requestId,
        "new_message",
        `New message from ${student.name} on request ${code}.`,
        messageAt
      );
      if (technician) {
        await insertNotification(
          connection,
          dormId,
          technician.id,
          requestId,
          "new_message",
          `New message from ${student.name} on request ${code}.`,
          messageAt
        );

        const replyAt = formatUtc(new Date(createdAt.getTime() + 35 * 60 * 1000));
        await connection.execute(
          "INSERT INTO messages (request_id, sender_id, text, created_at) VALUES (?, ?, ?, ?)",
          [requestId, technician.id, "Thanks for reporting this. I will check it and update you here.", replyAt]
        );
        await insertNotification(
          connection,
          dormId,
          student.id,
          requestId,
          "new_message",
          `New message from ${technician.name} on request ${code}.`,
          replyAt
        );
      }
    }

    await connection.commit();
    console.log(`Seeded ${demoUsers.length} demo accounts and ${demoRequests.length} repair requests.`);
    console.log(`Demo password for all accounts: ${DEMO_PASSWORD}`);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

if (require.main === module) {
  seedDemoData()
    .catch((error) => {
      console.error("Database seeding failed:", error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await db.end();
    });
}

module.exports = { seedDemoData };
