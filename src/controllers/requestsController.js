const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");
const { toIsoDate } = require("../utils/dates");
const { requestCode } = require("../utils/requestCode");
const {
  getSystemSettings,
  insertNotification
} = require("../services/systemSettings");
const {
  assertRequestDeletable,
  assertRequestEditable,
  nextRequestStatus,
  toMysqlUtc
} = require("../services/requestWorkflow");
const { assertCostReportAllowsCompletion } = require("../services/costReportWorkflow");

const requestSelection = `
  SELECT
    r.id,
    r.student_id,
    r.room_number,
    r.problem_type,
    category.label_en AS problem_type_label_en,
    category.label_km AS problem_type_label_km,
    r.description,
    r.priority,
    r.status,
    r.technician_id,
    r.estimated_time,
    r.confirmed_by_student,
    r.rating,
    r.created_at,
    r.updated_at,
    t.name AS technician_name,
    EXISTS (
      SELECT 1
      FROM notifications n
      WHERE n.request_id = r.id
        AND n.dorm_id = r.dorm_id
        AND n.user_id = ?
        AND n.type = 'new_message'
        AND n.is_read = 0
    ) AS has_unread_message,
    edit.edited_at AS last_edited_at,
    editor.name AS last_edited_by
  FROM requests r
  JOIN problem_categories category
    ON category.dorm_id = r.dorm_id AND category.category_key = r.problem_type
  LEFT JOIN users t ON t.id = r.technician_id AND t.dorm_id = r.dorm_id
  LEFT JOIN (
    SELECT request_id, MAX(id) AS id
    FROM request_edit_history
    GROUP BY request_id
  ) latest_edit ON latest_edit.request_id = r.id
  LEFT JOIN request_edit_history edit ON edit.id = latest_edit.id
  LEFT JOIN users editor ON editor.id = edit.edited_by AND editor.dorm_id = r.dorm_id
`;

function photoUrl(requestId, photoId) {
  return `/api/requests/${requestId}/photos/${photoId}`;
}

async function saveRequestPhotos(connection, requestId, files, savedPaths, startingOrder = 0) {
  const photos = [];
  if (files.length === 0) {
    return photos;
  }

  await fs.mkdir(config.uploadDir, { recursive: true });
  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const fileName = `${crypto.randomUUID()}.${file.detectedExtension}`;
    const filePath = path.join(config.uploadDir, fileName);
    savedPaths.push(filePath);
    await fs.writeFile(filePath, file.buffer, { flag: "wx", mode: 0o600 });

    const [result] = await connection.execute(
      `INSERT INTO request_photos (request_id, file_name, mime_type, sort_order)
       VALUES (?, ?, ?, ?)`,
      [requestId, fileName, file.detectedMimeType, startingOrder + index + 1]
    );
    photos.push({
      id: result.insertId,
      url: photoUrl(requestId, result.insertId),
      mimeType: file.detectedMimeType
    });
  }

  return photos;
}

async function removeSavedPhotos(filePaths) {
  for (const filePath of filePaths) {
    try {
      await fs.unlink(filePath);
    } catch (error) {
      if (error.code !== "ENOENT") {
        console.error("Could not remove a request photo file:", error.message);
      }
    }
  }
}

function listItem(row) {
  return {
    id: row.id,
    code: requestCode(row.id),
    roomNumber: row.room_number,
    problemType: row.problem_type,
    problemTypeLabels: {
      en: row.problem_type_label_en,
      km: row.problem_type_label_km
    },
    description: row.description,
    priority: row.priority,
    status: row.status,
    technician: row.technician_id
      ? { id: row.technician_id, name: row.technician_name }
      : null,
    estimatedTime: toIsoDate(row.estimated_time),
    createdAt: toIsoDate(row.created_at),
    updatedAt: toIsoDate(row.updated_at),
    lastEditedAt: toIsoDate(row.last_edited_at),
    lastEditedBy: row.last_edited_by,
    hasUnreadMessage: Boolean(row.has_unread_message)
  };
}

function pagination(query) {
  const page = query.page === undefined ? 1 : Number.parseInt(query.page, 10);
  const requestedLimit = query.limit === undefined ? 20 : Number.parseInt(query.limit, 10);
  const limit = Math.min(requestedLimit, 100);
  return { page, limit, offset: (page - 1) * limit };
}

async function sendRequestList(res, userId, dormId, conditions, parameters, page, limit, orderBy) {
  const whereSql = ["r.dorm_id = ?", "r.deleted_at IS NULL", ...conditions].join(" AND ");
  const scopedParameters = [dormId, ...parameters];
  const [countRows] = await db.execute(
    `SELECT COUNT(*) AS total FROM requests r WHERE ${whereSql}`,
    scopedParameters
  );
  const [rows] = await db.execute(
    `${requestSelection}
     WHERE ${whereSql}
     ORDER BY ${orderBy}
     LIMIT ? OFFSET ?`,
    [userId, ...scopedParameters, limit, (page - 1) * limit]
  );

  return res.json({
    data: rows.map(listItem),
    page,
    limit,
    total: Number(countRows[0].total)
  });
}

async function assertActiveProblemCategory(connection, dormId, categoryKey, allowInactive = false) {
  const [rows] = await connection.execute(
    `SELECT category_key
     FROM problem_categories
     WHERE dorm_id = ? AND category_key = ? AND (is_active = 1 OR ? = 1)
     LIMIT 1`,
    [dormId, categoryKey, allowInactive ? 1 : 0]
  );
  if (!rows[0]) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose an active problem category.", {
      problemType: "Choose an active problem category."
    });
  }
}

async function createRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;
  const savedPaths = [];

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    await assertActiveProblemCategory(connection, req.user.dormId, req.body.problemType);
    const settings = await getSystemSettings(req.user.dormId, connection);
    if (req.validatedPhotos.length > settings.photoMaxCount) {
      throw new AppError(400, "VALIDATION_ERROR", "Attach fewer photos.", {
        photos: `Choose up to ${settings.photoMaxCount} photos.`
      });
    }

    const [result] = await connection.execute(
      `INSERT INTO requests (dorm_id, student_id, room_number, problem_type, description)
       VALUES (?, ?, ?, ?, ?)`,
      [req.user.dormId, req.user.id, req.body.roomNumber, req.body.problemType, req.body.description]
    );
    const requestId = result.insertId;

    await connection.execute(
      `INSERT INTO status_history (request_id, old_status, status, changed_by)
       VALUES (?, ?, ?, ?)`,
      [requestId, null, "Submitted", req.user.id]
    );
    const photos = await saveRequestPhotos(
      connection,
      requestId,
      req.validatedPhotos,
      savedPaths
    );
    const [rows] = await connection.execute(
      `SELECT r.id, r.room_number, r.problem_type, category.label_en AS problem_type_label_en,
              category.label_km AS problem_type_label_km, r.description, r.priority,
              status, technician_id, estimated_time, created_at
       FROM requests r
       JOIN problem_categories category
         ON category.dorm_id = r.dorm_id AND category.category_key = r.problem_type
       WHERE r.id = ? AND r.dorm_id = ?`,
      [requestId, req.user.dormId]
    );

    await connection.commit();
    transactionStarted = false;

    const request = rows[0];
    return res.status(201).json({
      id: request.id,
      code: requestCode(request.id),
      roomNumber: request.room_number,
      problemType: request.problem_type,
      problemTypeLabels: {
        en: request.problem_type_label_en,
        km: request.problem_type_label_km
      },
      description: request.description,
      photos,
      photoUrls: photos.map((photo) => photo.url),
      photoUrl: photos.length > 0 ? photos[0].url : null,
      priority: request.priority,
      status: request.status,
      technician: null,
      estimatedTime: toIsoDate(request.estimated_time),
      createdAt: toIsoDate(request.created_at),
      lastEditedAt: null,
      lastEditedBy: null
    });
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request creation:", rollbackError);
      }
    }
    await removeSavedPhotos(savedPaths);
    return next(error);
  } finally {
    connection.release();
  }
}

async function listRequests(req, res, next) {
  try {
    const { page, limit } = pagination(req.query);
    const conditions = [];
    const parameters = [];

    if (req.user.role === "student") {
      conditions.push("r.student_id = ?");
      parameters.push(req.user.id);
    }

    if (req.query.q) {
      const search = req.query.q.trim();
      const idSearch = search.replace(/^DF-/i, "");
      const requestId = /^\d+$/.test(idSearch) ? Number(idSearch) : null;
      conditions.push(`(
        r.room_number LIKE ?
        OR r.problem_type LIKE ?
        OR (? IS NOT NULL AND r.id = ?)
        OR CONCAT('DF-', LPAD(CAST(r.id AS CHAR), 4, '0')) LIKE ?
      )`);
      parameters.push(`${search}%`, `${search}%`, requestId, requestId, `%${search}%`);
    }

    if (req.query.status) {
      conditions.push("r.status = ?");
      parameters.push(req.query.status);
    }
    if (req.query.priority) {
      conditions.push("r.priority = ?");
      parameters.push(req.query.priority);
    }
    if (req.query.problemType) {
      conditions.push("r.problem_type = ?");
      parameters.push(req.query.problemType);
    }

    return await sendRequestList(
      res,
      req.user.id,
      req.user.dormId,
      conditions,
      parameters,
      page,
      limit,
      "r.created_at DESC, r.id DESC"
    );
  } catch (error) {
    return next(error);
  }
}

async function listOpenRequests(req, res, next) {
  try {
    const { page, limit } = pagination(req.query);
    const conditions = ["r.status <> ?"];
    const parameters = ["Done"];

    if (req.user.role === "technician") {
      conditions.push("r.technician_id = ?");
      parameters.push(req.user.id);
    }
    if (req.query.priority) {
      conditions.push("r.priority = ?");
      parameters.push(req.query.priority);
    }

    return await sendRequestList(
      res,
      req.user.id,
      req.user.dormId,
      conditions,
      parameters,
      page,
      limit,
      "CASE WHEN r.priority = 'urgent' THEN 0 ELSE 1 END, r.created_at ASC, r.id ASC"
    );
  } catch (error) {
    return next(error);
  }
}

async function getRequest(req, res, next) {
  try {
    const request = await fetchRequestDetails(req.params.id, req.user.dormId);
    if (!request) {
      return next(new AppError(404, "NOT_FOUND", "Request not found."));
    }
    if (req.user.role === "student" && request.studentId !== req.user.id) {
      return next(new AppError(403, "FORBIDDEN", "You cannot open this request."));
    }
    if (req.user.role === "technician" && request.technicianId !== req.user.id) {
      return next(new AppError(403, "FORBIDDEN", "You can open only requests assigned to you."));
    }

    return res.json(request.data);
  } catch (error) {
    return next(error);
  }
}

async function fetchRequestDetails(requestId, dormId) {
    const [rows] = await db.execute(
      `SELECT
         r.id,
         r.student_id,
         s.name AS student_name,
         r.room_number,
         r.problem_type,
         category.label_en AS problem_type_label_en,
         category.label_km AS problem_type_label_km,
         r.description,
         r.priority,
         r.status,
         r.technician_id,
         t.name AS technician_name,
         r.estimated_time,
         r.confirmed_by_student,
         r.rating,
         r.created_at,
         r.updated_at
       FROM requests r
       JOIN users s ON s.id = r.student_id AND s.dorm_id = r.dorm_id
       JOIN problem_categories category
         ON category.dorm_id = r.dorm_id AND category.category_key = r.problem_type
       LEFT JOIN users t ON t.id = r.technician_id AND t.dorm_id = r.dorm_id
       WHERE r.id = ? AND r.dorm_id = ? AND r.deleted_at IS NULL
       LIMIT 1`,
      [requestId, dormId]
    );
    const row = rows[0];
    if (!row) {
      return null;
    }

    const [historyRows] = await db.execute(
      `SELECT h.status, h.changed_at, h.note, u.name AS changed_by
       FROM status_history h
       JOIN requests request ON request.id = h.request_id AND request.dorm_id = ?
       JOIN users u ON u.id = h.changed_by AND u.dorm_id = request.dorm_id
       WHERE h.request_id = ?
       ORDER BY h.changed_at ASC, h.id ASC`,
      [dormId, row.id]
    );
    const [editRows] = await db.execute(
      `SELECT u.name AS edited_by, e.edited_at
       FROM request_edit_history e
       JOIN requests request ON request.id = e.request_id AND request.dorm_id = ?
       JOIN users u ON u.id = e.edited_by AND u.dorm_id = request.dorm_id
       WHERE e.request_id = ?
       ORDER BY e.edited_at ASC, e.id ASC`,
      [dormId, row.id]
    );
    const [assignmentRows] = await db.execute(
      `SELECT assigned_by.name AS assigned_by, technician.name AS technician_name,
              assignment.estimated_time, assignment.assigned_at
       FROM request_assignment_history assignment
       JOIN requests request
         ON request.id = assignment.request_id AND request.dorm_id = ?
       JOIN users assigned_by
         ON assigned_by.id = assignment.assigned_by AND assigned_by.dorm_id = request.dorm_id
       JOIN users technician
         ON technician.id = assignment.technician_id AND technician.dorm_id = request.dorm_id
       WHERE assignment.request_id = ?
       ORDER BY assignment.assigned_at ASC, assignment.id ASC`,
      [dormId, row.id]
    );
    const [photoRows] = await db.execute(
      `SELECT id, mime_type, sort_order
       FROM request_photos
       WHERE request_id = ?
       ORDER BY sort_order ASC`,
      [row.id]
    );
    const photos = photoRows.map((photo) => ({
      id: photo.id,
      url: photoUrl(row.id, photo.id),
      mimeType: photo.mime_type,
      sortOrder: photo.sort_order
    }));
    const history = [
      ...historyRows.map((entry) => ({
        type: "status",
        status: entry.status,
        changedBy: entry.changed_by,
        changedAt: toIsoDate(entry.changed_at),
        note: entry.note
      })),
      ...editRows.map((entry) => ({
        type: "edit",
        changedBy: entry.edited_by,
        changedAt: toIsoDate(entry.edited_at)
      })),
      ...assignmentRows.map((entry) => ({
        type: "assignment",
        changedBy: entry.assigned_by,
        technicianName: entry.technician_name,
        estimatedTime: toIsoDate(entry.estimated_time),
        changedAt: toIsoDate(entry.assigned_at)
      }))
    ].sort((first, second) => first.changedAt.localeCompare(second.changedAt));

    return {
      studentId: row.student_id,
      technicianId: row.technician_id,
      data: {
      id: row.id,
      code: requestCode(row.id),
      student: { id: row.student_id, name: row.student_name },
      roomNumber: row.room_number,
      problemType: row.problem_type,
      problemTypeLabels: {
        en: row.problem_type_label_en,
        km: row.problem_type_label_km
      },
      description: row.description,
      photos,
      photoUrls: photos.map((photo) => photo.url),
      photoUrl: photos.length > 0 ? photos[0].url : null,
      priority: row.priority,
      status: row.status,
      technician: row.technician_id
        ? { id: row.technician_id, name: row.technician_name }
        : null,
      estimatedTime: toIsoDate(row.estimated_time),
      confirmedByStudent: Boolean(row.confirmed_by_student),
      rating: row.rating,
      history,
      createdAt: toIsoDate(row.created_at),
      updatedAt: toIsoDate(row.updated_at),
      lastEditedAt: editRows.length > 0
        ? toIsoDate(editRows[editRows.length - 1].edited_at)
        : null,
      lastEditedBy: editRows.length > 0
        ? editRows[editRows.length - 1].edited_by
        : null
      }
    };
}

function parseKeptPhotoIds(value) {
  if (value === undefined) {
    return [];
  }

  const values = Array.isArray(value) ? value : [value];
  if (values.length > 5 || values.some((id) => typeof id !== "string" || !/^\d+$/.test(id))) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose valid photos to keep.", {
      photos: "Choose valid photos to keep."
    });
  }

  const ids = values.map(Number);
  if (
    ids.some((id) => !Number.isSafeInteger(id) || id < 1 || id > 4294967295)
    || new Set(ids).size !== ids.length
  ) {
    throw new AppError(400, "VALIDATION_ERROR", "Choose valid photos to keep.", {
      photos: "Choose valid photos to keep."
    });
  }
  return ids;
}

async function updateRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;
  let committed = false;
  const savedPaths = [];
  let removedPaths = [];

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [requestRows] = await connection.execute(
      `SELECT student_id, technician_id, status, deleted_at, problem_type
       FROM requests
       WHERE id = ? AND dorm_id = ?
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = requestRows[0];
    if (!request || request.deleted_at) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (Number(request.student_id) !== Number(req.user.id)) {
      throw new AppError(403, "FORBIDDEN", "You cannot edit this request.");
    }
    const settings = await getSystemSettings(req.user.dormId, connection);
    assertRequestEditable(request.status, settings.studentEditUntil);
    await assertActiveProblemCategory(
      connection,
      req.user.dormId,
      req.body.problemType,
      req.body.problemType === request.problem_type
    );

    const keptPhotoIds = parseKeptPhotoIds(req.body.keepPhotoIds);
    const [existingPhotos] = await connection.execute(
      `SELECT id, file_name, mime_type
       FROM request_photos
       WHERE request_id = ?
       ORDER BY sort_order ASC
       FOR UPDATE`,
      [req.params.id]
    );
    const photosById = new Map(existingPhotos.map((photo) => [Number(photo.id), photo]));
    if (keptPhotoIds.some((id) => !photosById.has(id))) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose photos attached to this request.", {
        photos: "Choose photos attached to this request."
      });
    }
    if (
      keptPhotoIds.length + req.validatedPhotos.length > settings.photoMaxCount
      && (keptPhotoIds.length <= settings.photoMaxCount || req.validatedPhotos.length > 0)
    ) {
      throw new AppError(400, "VALIDATION_ERROR", "Attach fewer photos.", {
        photos: `Choose up to ${settings.photoMaxCount} photos.`
      });
    }

    const keptPhotos = keptPhotoIds.map((id) => photosById.get(id));
    removedPaths = existingPhotos
      .filter((photo) => !keptPhotoIds.includes(Number(photo.id)))
      .map((photo) => path.join(config.uploadDir, photo.file_name));

    await connection.execute(
      `UPDATE requests
       SET room_number = ?, problem_type = ?, description = ?
       WHERE id = ? AND dorm_id = ?`,
      [req.body.roomNumber, req.body.problemType, req.body.description, req.params.id, req.user.dormId]
    );
    await connection.execute(
      "DELETE FROM request_photos WHERE request_id = ?",
      [req.params.id]
    );
    for (const [index, photo] of keptPhotos.entries()) {
      await connection.execute(
        `INSERT INTO request_photos (request_id, file_name, mime_type, sort_order)
         VALUES (?, ?, ?, ?)`,
        [req.params.id, photo.file_name, photo.mime_type, index + 1]
      );
    }
    await saveRequestPhotos(
      connection,
      Number(req.params.id),
      req.validatedPhotos,
      savedPaths,
      keptPhotos.length
    );
    await connection.execute(
      "INSERT INTO request_edit_history (request_id, edited_by) VALUES (?, ?)",
      [req.params.id, req.user.id]
    );

    const [managerRows] = await connection.execute(
      "SELECT id FROM users WHERE dorm_id = ? AND role = 'manager'",
      [req.user.dormId]
    );
    const recipients = new Set(managerRows.map((manager) => Number(manager.id)));
    if (request.technician_id) {
      recipients.add(Number(request.technician_id));
    }
    const notificationText = `Request ${requestCode(Number(req.params.id))} was edited by ${req.user.name}.`;
    for (const recipientId of recipients) {
      await insertNotification(
        connection,
        req.user.dormId,
        recipientId,
        req.params.id,
        "request_edited",
        notificationText
      );
    }

    await connection.commit();
    transactionStarted = false;
    committed = true;
    await removeSavedPhotos(removedPaths);
    const updatedRequest = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(updatedRequest.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request edit:", rollbackError);
      }
    }
    if (!committed) {
      await removeSavedPhotos(savedPaths);
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function deleteRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT student_id, status, deleted_at
       FROM requests
       WHERE id = ? AND dorm_id = ?
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = rows[0];
    if (!request || request.deleted_at) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (Number(request.student_id) !== Number(req.user.id)) {
      throw new AppError(403, "FORBIDDEN", "You cannot delete this request.");
    }
    const settings = await getSystemSettings(req.user.dormId, connection);
    assertRequestDeletable(request.status, settings.studentDeleteUntil);

    await connection.execute(
      `UPDATE requests
       SET deleted_at = UTC_TIMESTAMP(), deleted_by = ?
       WHERE id = ? AND dorm_id = ?`,
      [req.user.id, req.params.id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;
    return res.status(204).end();
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request deletion:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function updatePriority(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT id FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    if (rows.length === 0) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    await connection.execute(
      "UPDATE requests SET priority = ? WHERE id = ? AND dorm_id = ?",
      [req.body.priority, req.params.id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;
    const request = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(request.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back priority update:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function assignRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [requests] = await connection.execute(
      `SELECT student_id, technician_id, status FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = requests[0];
    if (!request) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (request.status === "Done") {
      throw new AppError(409, "INVALID_TRANSITION", "A completed request cannot be assigned.");
    }

    const [technicians] = await connection.execute(
      `SELECT id, name FROM users
       WHERE id = ? AND dorm_id = ? AND role = 'technician' AND is_active = 1 LIMIT 1`,
      [req.body.technicianId, req.user.dormId]
    );
    const technician = technicians[0];
    if (!technician) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a valid technician.", {
        technicianId: "Choose an existing technician."
      });
    }

    const oldStatus = request.status;
    const newStatus = oldStatus === "Submitted" ? "Assigned" : oldStatus;
    await connection.execute(
      `UPDATE requests
       SET technician_id = ?, estimated_time = ?, status = ?
       WHERE id = ? AND dorm_id = ?`,
      [technician.id, toMysqlUtc(req.body.estimatedTime), newStatus, req.params.id, req.user.dormId]
    );
    await connection.execute(
      `INSERT INTO request_assignment_history
         (request_id, technician_id, assigned_by, estimated_time)
       VALUES (?, ?, ?, ?)`,
      [req.params.id, technician.id, req.user.id, toMysqlUtc(req.body.estimatedTime)]
    );
    if (oldStatus === "Submitted") {
      await connection.execute(
        `INSERT INTO status_history (request_id, old_status, status, changed_by)
         VALUES (?, ?, ?, ?)`,
        [req.params.id, oldStatus, "Assigned", req.user.id]
      );
    }
    if (oldStatus === "Submitted" || request.technician_id !== technician.id) {
      const code = requestCode(Number(req.params.id));
      await insertNotification(
        connection,
        req.user.dormId,
        request.student_id,
        req.params.id,
        "assigned",
        `Your request ${code} was assigned to ${technician.name}.`
      );
      if (request.technician_id !== technician.id) {
        await insertNotification(
          connection,
          req.user.dormId,
          technician.id,
          req.params.id,
          "assigned",
          `Request ${code} was assigned to you.`
        );
      }
    }

    await connection.commit();
    transactionStarted = false;
    const updatedRequest = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(updatedRequest.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request assignment:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function updateStatus(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT student_id, technician_id, status FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = rows[0];
    if (!request) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (req.user.role === "technician" && request.technician_id !== req.user.id) {
      throw new AppError(403, "FORBIDDEN", "You can update only requests assigned to you.");
    }

    const nextStatus = nextRequestStatus(request.status);
    if (req.body.status !== nextStatus) {
      throw new AppError(
        409,
        "INVALID_TRANSITION",
        `A request can move from ${request.status} to ${nextStatus} next.`
      );
    }

    if (nextStatus === "Done") {
      const [costReports] = await connection.execute(
        `SELECT report.id, review.decision
         FROM request_cost_reports report
         LEFT JOIN request_cost_reviews review ON review.cost_report_id = report.id
         WHERE report.request_id = ?
         ORDER BY report.revision DESC
         LIMIT 1`,
        [req.params.id]
      );
      assertCostReportAllowsCompletion(costReports[0]);
    }

    await connection.execute(
      `UPDATE requests
       SET status = ?,
           completed_at = CASE WHEN ? = 'Done' THEN CURRENT_TIMESTAMP ELSE completed_at END
       WHERE id = ? AND dorm_id = ?`,
      [nextStatus, nextStatus, req.params.id, req.user.dormId]
    );
    await connection.execute(
      `INSERT INTO status_history (request_id, old_status, status, changed_by)
       VALUES (?, ?, ?, ?)`,
      [req.params.id, request.status, nextStatus, req.user.id]
    );
    await insertNotification(
      connection,
      req.user.dormId,
      request.student_id,
      req.params.id,
      "status_changed",
      `Your request ${requestCode(Number(req.params.id))} is now ${nextStatus}.`
    );

    await connection.commit();
    transactionStarted = false;
    const updatedRequest = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(updatedRequest.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request status update:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function confirmRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT student_id, status
       FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = rows[0];
    if (!request) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (Number(request.student_id) !== Number(req.user.id)) {
      throw new AppError(403, "FORBIDDEN", "You cannot confirm this request.");
    }
    if (request.status !== "Done") {
      throw new AppError(409, "INVALID_TRANSITION", "Only completed requests can be confirmed.");
    }

    await connection.execute(
      "UPDATE requests SET confirmed_by_student = 1 WHERE id = ? AND dorm_id = ?",
      [req.params.id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;

    const updatedRequest = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(updatedRequest.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request confirmation:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function rateRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT student_id, status, confirmed_by_student, rating
       FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = rows[0];
    if (!request) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (Number(request.student_id) !== Number(req.user.id)) {
      throw new AppError(403, "FORBIDDEN", "You cannot rate this request.");
    }
    if (request.status !== "Done" || !request.confirmed_by_student) {
      throw new AppError(409, "INVALID_TRANSITION", "Confirm the completed repair before rating it.");
    }
    if (request.rating !== null) {
      throw new AppError(409, "RATING_ALREADY_SUBMITTED", "You have already rated this repair.");
    }

    await connection.execute(
      "UPDATE requests SET rating = ? WHERE id = ? AND dorm_id = ?",
      [req.body.rating, req.params.id, req.user.dormId]
    );
    await connection.commit();
    transactionStarted = false;

    const updatedRequest = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(updatedRequest.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request rating:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function reopenRequest(req, res, next) {
  const connection = await db.getConnection();
  let transactionStarted = false;

  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.execute(
      `SELECT student_id, technician_id, status
       FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = rows[0];
    if (!request) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (Number(request.student_id) !== Number(req.user.id)) {
      throw new AppError(403, "FORBIDDEN", "You cannot reopen this request.");
    }
    if (request.status !== "Done") {
      throw new AppError(409, "INVALID_TRANSITION", "Only completed requests can be reopened.");
    }
    if (!request.technician_id) {
      throw new AppError(409, "INVALID_TRANSITION", "A completed request must have an assigned technician.");
    }

    const reason = typeof req.body?.reason === "string"
      ? req.body.reason.trim() || null
      : null;
    await connection.execute(
      `UPDATE requests
       SET status = 'Assigned',
           confirmed_by_student = 0,
           rating = NULL,
           completed_at = NULL
       WHERE id = ? AND dorm_id = ?`,
      [req.params.id, req.user.dormId]
    );
    await connection.execute(
      `INSERT INTO status_history (request_id, old_status, status, changed_by, note)
       VALUES (?, 'Done', 'Assigned', ?, ?)`,
      [req.params.id, req.user.id, reason]
    );

    const [managerRows] = await connection.execute(
      "SELECT id FROM users WHERE dorm_id = ? AND role = 'manager' AND is_active = 1",
      [req.user.dormId]
    );
    const code = requestCode(Number(req.params.id));
    for (const manager of managerRows) {
      await insertNotification(
        connection,
        req.user.dormId,
        manager.id,
        req.params.id,
        "reopened",
        `Request ${code} was reopened by the student.`
      );
    }
    await insertNotification(
      connection,
      req.user.dormId,
      request.technician_id,
      req.params.id,
      "reopened",
      `Request ${code} was reopened and assigned to you again.`
    );

    await connection.commit();
    transactionStarted = false;

    const updatedRequest = await fetchRequestDetails(req.params.id, req.user.dormId);
    return res.json(updatedRequest.data);
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back request reopening:", rollbackError);
      }
    }
    return next(error);
  } finally {
    connection.release();
  }
}

async function getRequestPhoto(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT p.file_name, p.mime_type, r.student_id, r.technician_id
       FROM request_photos p
       JOIN requests r ON r.id = p.request_id
       WHERE p.request_id = ? AND p.id = ? AND r.dorm_id = ? AND r.deleted_at IS NULL
       LIMIT 1`,
      [req.params.id, req.params.photoId, req.user.dormId]
    );
    const photo = rows[0];

    if (!photo) {
      return next(new AppError(404, "NOT_FOUND", "Photo not found."));
    }
    if (req.user.role === "student" && photo.student_id !== req.user.id) {
      return next(new AppError(403, "FORBIDDEN", "You cannot view this photo."));
    }
    if (req.user.role === "technician" && photo.technician_id !== req.user.id) {
      return next(new AppError(403, "FORBIDDEN", "You can view only photos for requests assigned to you."));
    }

    return res.sendFile(photo.file_name, {
      root: config.uploadDir,
      dotfiles: "deny",
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": photo.mime_type,
        "X-Content-Type-Options": "nosniff"
      }
    }, (error) => {
      if (!error) {
        return;
      }
      if (error.code === "ENOENT" || error.status === 404) {
        return next(new AppError(404, "NOT_FOUND", "Photo file not found."));
      }
      return next(error);
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createRequest,
  listRequests,
  listOpenRequests,
  getRequest,
  updateRequest,
  deleteRequest,
  getRequestPhoto,
  updatePriority,
  assignRequest,
  updateStatus,
  confirmRequest,
  rateRequest,
  reopenRequest,
  fetchRequestDetails
};
