const db = require("../config/db");
const AppError = require("../utils/AppError");
const { requestCode } = require("../utils/requestCode");
const { toIsoDate } = require("../utils/dates");

function monthRange(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const nextMonth = new Date(Date.UTC(year, monthNumber, 1));
  return {
    start: `${month}-01 00:00:00`,
    end: `${nextMonth.toISOString().slice(0, 10)} 00:00:00`
  };
}

async function assertRequestAccess(requestId, user) {
  const [rows] = await db.execute(
    `SELECT id, student_id, technician_id, status
     FROM requests
     WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
     LIMIT 1`,
    [requestId, user.dormId]
  );
  const request = rows[0];
  if (!request) {
    throw new AppError(404, "NOT_FOUND", "Request not found.");
  }
  if (
    user.role !== "manager"
    && (user.role !== "technician" || Number(request.technician_id) !== Number(user.id))
  ) {
    throw new AppError(403, "FORBIDDEN", "You can view costs only for a request assigned to you.");
  }
  return request;
}

async function getRequestCostReports(req, res, next) {
  try {
    await assertRequestAccess(req.params.id, req.user);
    const [reports] = await db.execute(
      `SELECT report.id, report.revision, report.currency, report.labor_amount,
              report.notes, report.supersedes_id, report.submitted_at,
              submitter.name AS submitted_by,
              review.decision, review.note AS review_note, review.reviewed_at,
              reviewer.name AS reviewed_by,
              COALESCE(materials.material_amount, 0) AS material_amount,
              report.labor_amount + COALESCE(materials.material_amount, 0) AS total_amount
       FROM request_cost_reports report
       JOIN requests request ON request.id = report.request_id
         AND request.dorm_id = ?
       JOIN users submitter ON submitter.id = report.submitted_by
         AND submitter.dorm_id = request.dorm_id
       LEFT JOIN request_cost_reviews review ON review.cost_report_id = report.id
       LEFT JOIN users reviewer
         ON reviewer.id = review.reviewed_by AND reviewer.dorm_id = request.dorm_id
       LEFT JOIN (
         SELECT cost_report_id, SUM(line_total) AS material_amount
         FROM request_cost_report_items
         GROUP BY cost_report_id
       ) materials ON materials.cost_report_id = report.id
       WHERE report.request_id = ? AND request.deleted_at IS NULL
       ORDER BY report.revision DESC`,
      [req.user.dormId, req.params.id]
    );
    if (reports.length === 0) {
      return res.json({ data: [] });
    }

    const reportIds = reports.map((report) => report.id);
    const placeholders = reportIds.map(() => "?").join(", ");
    const [items] = await db.execute(
      `SELECT cost_report_id, item_name, quantity, unit_cost, line_total
       FROM request_cost_report_items
       WHERE cost_report_id IN (${placeholders})
       ORDER BY cost_report_id DESC, id ASC`,
      reportIds
    );
    const itemsByReport = new Map();
    for (const item of items) {
      if (!itemsByReport.has(item.cost_report_id)) {
        itemsByReport.set(item.cost_report_id, []);
      }
      itemsByReport.get(item.cost_report_id).push({
        name: item.item_name,
        quantity: item.quantity,
        unitCost: item.unit_cost,
        total: item.line_total
      });
    }

    return res.json({
      data: reports.map((report) => ({
        id: report.id,
        revision: report.revision,
        currency: report.currency,
        laborAmount: report.labor_amount,
        materialAmount: report.material_amount,
        totalAmount: report.total_amount,
        notes: report.notes,
        supersedesId: report.supersedes_id,
        submittedBy: report.submitted_by,
        submittedAt: toIsoDate(report.submitted_at),
        status: report.decision || "pending",
        reviewNote: report.review_note,
        reviewedBy: report.reviewed_by,
        reviewedAt: toIsoDate(report.reviewed_at),
        materials: itemsByReport.get(report.id) || []
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function submitCostReport(req, res, next) {
  let connection;
  let transactionStarted = false;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [requests] = await connection.execute(
      `SELECT id, technician_id, status
       FROM requests
       WHERE id = ? AND dorm_id = ? AND deleted_at IS NULL
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const request = requests[0];
    if (!request) {
      throw new AppError(404, "NOT_FOUND", "Request not found.");
    }
    if (req.user.role !== "technician" || Number(request.technician_id) !== Number(req.user.id)) {
      throw new AppError(403, "FORBIDDEN", "Only the assigned technician can submit this cost report.");
    }
    const [latestReports] = await connection.execute(
      `SELECT report.id, report.revision, review.decision
       FROM request_cost_reports report
       LEFT JOIN request_cost_reviews review ON review.cost_report_id = report.id
       WHERE report.request_id = ? AND EXISTS (
         SELECT 1 FROM requests request
         WHERE request.id = report.request_id AND request.dorm_id = ?
       )
       ORDER BY report.revision DESC
       LIMIT 1
       FOR UPDATE`,
      [req.params.id, req.user.dormId]
    );
    const latest = latestReports[0];
    if (request.status === "Done" && (!latest || latest.decision !== "changes_requested")) {
      throw new AppError(
        409,
        "REQUEST_ALREADY_DONE",
        "A completed request accepts only corrections requested by the manager."
      );
    }
    if (latest && !latest.decision) {
      throw new AppError(409, "COST_REPORT_PENDING", "Wait for the manager to review the current cost report.");
    }
    if (latest && latest.decision === "approved") {
      throw new AppError(409, "COST_REPORT_ALREADY_APPROVED", "The manager approved the current cost report.");
    }

    const revision = latest ? latest.revision + 1 : 1;
    const [insert] = await connection.execute(
      `INSERT INTO request_cost_reports
         (request_id, revision, currency, labor_amount, notes, supersedes_id, submitted_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        req.params.id,
        revision,
        req.body.currency,
        req.body.laborAmount,
        req.body.notes ? req.body.notes.trim() : null,
        latest ? latest.id : null,
        req.user.id
      ]
    );
    for (const item of req.body.materials) {
      await connection.execute(
        `INSERT INTO request_cost_report_items
           (cost_report_id, item_name, quantity, unit_cost)
         VALUES (?, ?, ?, ?)`,
        [insert.insertId, item.name.trim(), item.quantity, item.unitCost]
      );
    }

    await connection.commit();
    transactionStarted = false;
    return res.status(201).json({
      data: {
        id: insert.insertId,
        requestId: Number(req.params.id),
        revision,
        currency: req.body.currency,
        status: "pending"
      }
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back cost report submission:", rollbackError.message);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function reviewCostReport(req, res, next) {
  let connection;
  let transactionStarted = false;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    transactionStarted = true;
    const [reports] = await connection.execute(
      `SELECT report.id
       FROM request_cost_reports report
       JOIN requests request ON request.id = report.request_id
       WHERE report.request_id = ? AND report.id = ? AND request.dorm_id = ?
       FOR UPDATE`,
      [req.params.id, req.params.reportId, req.user.dormId]
    );
    if (!reports[0]) {
      throw new AppError(404, "NOT_FOUND", "Cost report not found.");
    }
    const [existingReviews] = await connection.execute(
      "SELECT id FROM request_cost_reviews WHERE cost_report_id = ? LIMIT 1 FOR UPDATE",
      [req.params.reportId]
    );
    if (existingReviews[0]) {
      throw new AppError(409, "COST_REPORT_ALREADY_REVIEWED", "This cost report was already reviewed.");
    }

    await connection.execute(
      `INSERT INTO request_cost_reviews (cost_report_id, decision, reviewed_by, note)
       VALUES (?, ?, ?, ?)`,
      [
        req.params.reportId,
        req.body.decision === "approve" ? "approved" : "changes_requested",
        req.user.id,
        req.body.note ? req.body.note.trim() : null
      ]
    );
    await connection.commit();
    transactionStarted = false;
    return res.json({
      data: {
        id: Number(req.params.reportId),
        status: req.body.decision === "approve" ? "approved" : "changes_requested"
      }
    });
  } catch (error) {
    if (connection && transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back cost report review:", rollbackError.message);
      }
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function listPendingCostReviews(req, res, next) {
  try {
    const [rows] = await db.execute(
      `SELECT report.id AS report_id, report.revision, report.currency,
              report.labor_amount, report.submitted_at, request.id AS request_id,
              request.room_number, student.name AS student_name,
              technician.name AS technician_name, request.problem_type,
              category.label_en AS problem_type_label_en,
              category.label_km AS problem_type_label_km,
              COALESCE(materials.material_amount, 0) AS material_amount,
              report.labor_amount + COALESCE(materials.material_amount, 0) AS total_amount
       FROM request_cost_reports report
       JOIN requests request ON request.id = report.request_id
       JOIN users student ON student.id = request.student_id AND student.dorm_id = request.dorm_id
       JOIN users technician ON technician.id = report.submitted_by AND technician.dorm_id = request.dorm_id
       JOIN problem_categories category
         ON category.dorm_id = request.dorm_id AND category.category_key = request.problem_type
       LEFT JOIN (
         SELECT cost_report_id, SUM(line_total) AS material_amount
         FROM request_cost_report_items
         GROUP BY cost_report_id
       ) materials ON materials.cost_report_id = report.id
       LEFT JOIN request_cost_reviews review ON review.cost_report_id = report.id
       WHERE request.dorm_id = ? AND review.id IS NULL AND request.deleted_at IS NULL
       ORDER BY report.submitted_at ASC, report.id ASC`,
      [req.user.dormId]
    );
    return res.json({
      data: rows.map((row) => ({
        reportId: row.report_id,
        revision: row.revision,
        currency: row.currency,
        laborAmount: row.labor_amount,
        materialAmount: row.material_amount,
        totalAmount: row.total_amount,
        submittedAt: toIsoDate(row.submitted_at),
        requestId: row.request_id,
        code: requestCode(row.request_id),
        roomNumber: row.room_number,
        studentName: row.student_name,
        technicianName: row.technician_name,
        problemType: row.problem_type,
        problemTypeLabels: { en: row.problem_type_label_en, km: row.problem_type_label_km }
      }))
    });
  } catch (error) {
    return next(error);
  }
}

async function getMonthlyReport(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const range = monthRange(req.query.month);
    const offset = (page - 1) * limit;
    const reportDataQuery = `SELECT request.id AS request_id, request.room_number,
         request.problem_type, category.label_en AS problem_type_label_en,
         category.label_km AS problem_type_label_km, request.completed_at,
         student.name AS student_name, technician.name AS technician_name,
         approved.currency, approved.labor_amount,
         COALESCE(materials.material_amount, 0) AS material_amount,
         approved.labor_amount + COALESCE(materials.material_amount, 0) AS total_amount,
         latest_report.revision AS latest_revision,
         latest_review.decision AS latest_decision
       FROM requests request
       JOIN users student ON student.id = request.student_id AND student.dorm_id = request.dorm_id
       JOIN problem_categories category
         ON category.dorm_id = request.dorm_id AND category.category_key = request.problem_type
       LEFT JOIN users technician ON technician.id = request.technician_id AND technician.dorm_id = request.dorm_id
       LEFT JOIN (
         SELECT cost_report.request_id, cost_report.id, cost_report.revision,
                cost_report.currency, cost_report.labor_amount
         FROM request_cost_reports cost_report
         JOIN request_cost_reviews approved_review
           ON approved_review.cost_report_id = cost_report.id
          AND approved_review.decision = 'approved'
         JOIN (
           SELECT report.request_id, MAX(report.revision) AS revision
           FROM request_cost_reports report
           GROUP BY report.request_id
         ) latest_revision
           ON latest_revision.request_id = cost_report.request_id
          AND latest_revision.revision = cost_report.revision
       ) approved ON approved.request_id = request.id
       LEFT JOIN request_cost_reports latest_report
         ON latest_report.id = (
           SELECT MAX(newest_report.id)
           FROM request_cost_reports newest_report
           WHERE newest_report.request_id = request.id
         )
       LEFT JOIN request_cost_reviews latest_review
         ON latest_review.cost_report_id = latest_report.id
       LEFT JOIN (
         SELECT cost_report_id, SUM(line_total) AS material_amount
         FROM request_cost_report_items
         GROUP BY cost_report_id
       ) materials ON materials.cost_report_id = approved.id
       WHERE request.dorm_id = ? AND request.status = 'Done' AND request.deleted_at IS NULL
         AND request.completed_at >= ? AND request.completed_at < ?`;

    const [summaryRows] = await db.execute(
      `SELECT currency, SUM(labor_amount) AS labor_amount,
              SUM(material_amount) AS material_amount,
              SUM(labor_amount + material_amount) AS total_amount
       FROM (${reportDataQuery}) completed
       WHERE currency IS NOT NULL
       GROUP BY currency
       ORDER BY currency`,
      [req.user.dormId, range.start, range.end]
    );
    const [problemRows] = await db.execute(
      `SELECT category.category_key, category.label_en, category.label_km,
              COUNT(*) AS request_count
       FROM requests request
       JOIN problem_categories category
         ON category.dorm_id = request.dorm_id AND category.category_key = request.problem_type
       WHERE request.dorm_id = ? AND request.status = 'Done' AND request.deleted_at IS NULL
         AND request.completed_at >= ? AND request.completed_at < ?
       GROUP BY category.category_key, category.label_en, category.label_km
       ORDER BY request_count DESC, category.label_en`,
      [req.user.dormId, range.start, range.end]
    );
    const [costByProblemRows] = await db.execute(
      `SELECT completed.problem_type, completed.problem_type_label_en,
              completed.problem_type_label_km, completed.currency,
              SUM(completed.labor_amount + completed.material_amount) AS total_amount
       FROM (${reportDataQuery}) completed
       WHERE completed.currency IS NOT NULL
       GROUP BY completed.problem_type, completed.problem_type_label_en,
                completed.problem_type_label_km, completed.currency
       ORDER BY completed.problem_type_label_en, completed.currency`,
      [req.user.dormId, range.start, range.end]
    );
    const [requestRows] = await db.execute(
      `${reportDataQuery}
       ORDER BY request.completed_at DESC, request.id DESC
       LIMIT ? OFFSET ?`,
      [req.user.dormId, range.start, range.end, limit, offset]
    );
    const [countRows] = await db.execute(
      `SELECT COUNT(*) AS total
       FROM requests request
       WHERE request.dorm_id = ? AND request.status = 'Done' AND request.deleted_at IS NULL
         AND request.completed_at >= ? AND request.completed_at < ?`,
      [req.user.dormId, range.start, range.end]
    );

    const costsByProblem = new Map();
    for (const row of costByProblemRows) {
      if (!costsByProblem.has(row.problem_type)) {
        costsByProblem.set(row.problem_type, []);
      }
      costsByProblem.get(row.problem_type).push({
        currency: row.currency,
        totalAmount: row.total_amount
      });
    }

    return res.json({
      month: req.query.month,
      summary: summaryRows.map((row) => ({
        currency: row.currency,
        laborAmount: row.labor_amount,
        materialAmount: row.material_amount,
        totalAmount: row.total_amount
      })),
      problems: problemRows.map((row) => ({
        problemType: row.category_key,
        labels: { en: row.label_en, km: row.label_km },
        requestCount: row.request_count,
        costs: costsByProblem.get(row.category_key) || []
      })),
      data: requestRows.map((row) => ({
        id: row.request_id,
        code: requestCode(row.request_id),
        studentName: row.student_name,
        technicianName: row.technician_name,
        roomNumber: row.room_number,
        problemType: row.problem_type,
        problemTypeLabels: { en: row.problem_type_label_en, km: row.problem_type_label_km },
        completedAt: toIsoDate(row.completed_at),
        currency: row.currency,
        laborAmount: row.labor_amount,
        materialAmount: row.material_amount,
        totalAmount: row.currency ? row.total_amount : null,
        costStatus: row.latest_decision || (row.latest_revision ? "pending" : "not_submitted")
      })),
      page,
      limit,
      total: countRows[0].total
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getMonthlyReport,
  getRequestCostReports,
  listPendingCostReviews,
  reviewCostReport,
  submitCostReport
};
