const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const db = require("../config/db");
const config = require("../config/env");
const AppError = require("../utils/AppError");

function brandingDirectory() {
  return path.join(config.uploadDir, "dorm-branding");
}

const defaultPrimaryColors = new Set(["#5B45F5", "#2563EB"]);

async function getBranding(req, res, next) {
  try {
    const [[rows], features] = await Promise.all([
      db.execute(
        `SELECT dorm_branding.brand_name, dorm_branding.logo_file,
                dorm_branding.primary_color,
                dorms.slug AS dorm_slug, dorms.name AS dorm_name
         FROM dorms
         LEFT JOIN dorm_branding ON dorm_branding.dorm_id = dorms.id
         WHERE dorms.id = ? LIMIT 1`,
        [req.user.dormId]
      ),
      getPlanFeatures(req.user.dormId)
    ]);
    const row = rows[0];
    if (!row) {
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }
    return res.json({
      data: {
        brandName: row.brand_name || row.dorm_name,
        primaryColor: row.primary_color || "#5B45F5",
        logoUrl: row.logo_file ? `/api/dorms/${encodeURIComponent(row.dorm_slug)}/branding/logo` : null,
        backgroundUrl: null,
        canCustomPrimaryColor: Boolean(Number(features.can_custom_primary_color))
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function getPlanFeatures(dormId) {
  const [rows] = await db.execute(
    `SELECT plans.can_use_branding, plans.can_custom_primary_color,
            plans.can_hide_powered_by
     FROM subscriptions
     JOIN plans ON plans.id = subscriptions.plan_id
     WHERE subscriptions.dorm_id = ?
       AND subscriptions.state IN ('trial', 'active', 'past_due')
     ORDER BY subscriptions.created_at DESC
     LIMIT 1`,
    [dormId]
  );
  return rows[0] || { can_use_branding: 1, can_custom_primary_color: 0, can_hide_powered_by: 0 };
}

async function updateBranding(req, res, next) {
  let connection;
  const writtenFiles = [];
  try {
    const features = await getPlanFeatures(req.user.dormId);
    if (!Number(features.can_use_branding)) {
      throw new AppError(403, "FEATURE_NOT_AVAILABLE", "Your plan does not include dorm branding.");
    }

    const brandName = String(req.body.brandName || "").trim();
    const primaryColor = String(req.body.primaryColor || "#5B45F5").trim().toUpperCase();
    const removeLogo = req.body.removeLogo === true || req.body.removeLogo === "true";
    if (!brandName || brandName.length > 100) {
      throw new AppError(400, "VALIDATION_ERROR", "Brand name is required and cannot exceed 100 characters.", {
        brandName: "Enter a brand name of 100 characters or fewer."
      });
    }
    if (!/^#[0-9A-Fa-f]{6}$/.test(primaryColor)) {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a valid six-digit hex color.", {
        primaryColor: "Enter a color such as #2563EB."
      });
    }
    if (!Number(features.can_custom_primary_color) && !defaultPrimaryColors.has(primaryColor)) {
      throw new AppError(403, "FEATURE_NOT_AVAILABLE", "Custom primary colors require the Pro or Business plan.", {
        primaryColor: "Upgrade to Pro or Business to choose a custom color."
      });
    }

    const [existingRows] = await db.execute(
      `SELECT logo_file, logo_mime_type, background_file
       FROM dorm_branding WHERE dorm_id = ? LIMIT 1`,
      [req.user.dormId]
    );
    const existing = existingRows[0] || {};
    let logoFile = existing.logo_file || null;
    let logoMime = existing.logo_mime_type || null;

    const directory = brandingDirectory();
    const uploadedLogo = req.validatedBrandingFiles?.logo;
    if (uploadedLogo) {
      await fs.mkdir(directory, { recursive: true });
      const fileName = `${randomBytes(16).toString("hex")}.${uploadedLogo.detectedExtension}`;
      await fs.writeFile(path.join(directory, fileName), uploadedLogo.buffer);
      writtenFiles.push(fileName);
      logoFile = fileName;
      logoMime = uploadedLogo.detectedMimeType;
    } else if (removeLogo) {
      logoFile = null;
      logoMime = null;
    }

    connection = await db.getConnection();
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO dorm_branding (
         dorm_id, brand_name, logo_file, logo_mime_type,
         background_file, background_mime_type, primary_color
       ) VALUES (?, ?, ?, ?, NULL, NULL, ?)
       ON DUPLICATE KEY UPDATE
         brand_name = VALUES(brand_name),
         logo_file = VALUES(logo_file),
         logo_mime_type = VALUES(logo_mime_type),
         background_file = NULL,
         background_mime_type = NULL,
         primary_color = VALUES(primary_color)`,
      [
        req.user.dormId,
        brandName,
        logoFile,
        logoMime,
        primaryColor
      ]
    );
    await connection.commit();

    for (const oldFile of [
      (uploadedLogo || removeLogo) && existing.logo_file,
      existing.background_file
    ]) {
      if (oldFile) {
        await fs.unlink(path.join(directory, oldFile)).catch(() => {});
      }
    }

    const [dormRows] = await db.execute(
      "SELECT slug FROM dorms WHERE id = ? LIMIT 1",
      [req.user.dormId]
    );
    const slug = dormRows[0]?.slug;
    return res.json({
      data: {
        brandName,
        primaryColor,
        logoUrl: logoFile && slug ? `/api/dorms/${encodeURIComponent(slug)}/branding/logo` : null,
        backgroundUrl: null,
        canCustomPrimaryColor: Boolean(Number(features.can_custom_primary_color))
      }
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Could not roll back branding update:", rollbackError);
      }
    }
    for (const fileName of writtenFiles) {
      await fs.unlink(path.join(brandingDirectory(), fileName)).catch(() => {});
    }
    return next(error);
  } finally {
    if (connection) {
      connection.release();
    }
  }
}

async function deleteBrandingLogo(req, res, next) {
  try {
    const features = await getPlanFeatures(req.user.dormId);
    if (!Number(features.can_use_branding)) {
      throw new AppError(403, "FEATURE_NOT_AVAILABLE", "Your plan does not include dorm branding.");
    }

    const [rows] = await db.execute(
      `SELECT dorm_branding.brand_name, dorm_branding.logo_file,
              dorm_branding.primary_color, dorms.name AS dorm_name
       FROM dorms
       LEFT JOIN dorm_branding ON dorm_branding.dorm_id = dorms.id
       WHERE dorms.id = ? LIMIT 1`,
      [req.user.dormId]
    );
    const existing = rows[0];
    if (!existing) {
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }

    await db.execute(
      `UPDATE dorm_branding
       SET logo_file = NULL, logo_mime_type = NULL
       WHERE dorm_id = ?`,
      [req.user.dormId]
    );
    if (existing.logo_file) {
      await fs.unlink(path.join(brandingDirectory(), existing.logo_file)).catch(() => {});
    }

    return res.json({
      data: {
        brandName: existing.brand_name || existing.dorm_name,
        primaryColor: existing.primary_color || "#5B45F5",
        logoUrl: null,
        backgroundUrl: null,
        canCustomPrimaryColor: Boolean(Number(features.can_custom_primary_color))
      }
    });
  } catch (error) {
    return next(error);
  }
}

async function sendBrandingImage(req, res, next) {
  try {
    if (req.params.asset !== "logo") {
      throw new AppError(404, "NOT_FOUND", "Brand image not found.");
    }
    const [dormRows] = await db.execute(
      "SELECT id FROM dorms WHERE slug = ? AND status = 'active' AND archived_at IS NULL LIMIT 1",
      [req.params.slug]
    );
    const dorm = dormRows[0];
    if (!dorm) {
      throw new AppError(404, "NOT_FOUND", "Dorm not found.");
    }
    const [rows] = await db.execute(
      `SELECT logo_file AS file_name, logo_mime_type AS mime_type
       FROM dorm_branding WHERE dorm_id = ? LIMIT 1`,
      [dorm.id]
    );
    const branding = rows[0];
    if (!branding || !branding.file_name) {
      throw new AppError(404, "NOT_FOUND", "Brand image not found.");
    }
    if (!/^[a-f0-9]{32}\.(jpg|png)$/.test(branding.file_name)) {
      throw new Error("Dorm branding file name is invalid.");
    }
    const buffer = await fs.readFile(path.join(brandingDirectory(), branding.file_name));
    res.set({
      "Cache-Control": "public, max-age=300",
      "Content-Type": branding.mime_type,
      "X-Content-Type-Options": "nosniff"
    });
    return res.send(buffer);
  } catch (error) {
    if (error.code === "ENOENT") {
      return next(new AppError(404, "NOT_FOUND", "Brand image not found."));
    }
    return next(error);
  }
}

module.exports = { deleteBrandingLogo, getBranding, updateBranding, sendBrandingImage };
