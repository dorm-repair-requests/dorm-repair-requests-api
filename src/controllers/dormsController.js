const AppError = require("../utils/AppError");
const { getSystemSettings } = require("../services/systemSettings");
const { findActiveDormBySlug } = require("../services/dorms");
const db = require("../config/db");

async function getPublicBranding(req, res, next) {
  try {
    const dorm = await findActiveDormBySlug(req.params.slug);
    if (!dorm) {
      return next(new AppError(404, "NOT_FOUND", "Dorm not found."));
    }
    const settings = await getSystemSettings(dorm.id);
    const [brandingRows] = await db.execute(
      `SELECT brand_name, logo_file, background_file, primary_color
       FROM dorm_branding WHERE dorm_id = ? LIMIT 1`,
      [dorm.id]
    );
    const branding = brandingRows[0];
    return res.json({
      dormSlug: dorm.slug,
      dormName: branding?.brand_name || settings.dormName,
      primaryColor: branding?.primary_color || "#5B45F5",
      logoUrl: branding?.logo_file ? `/api/dorms/${encodeURIComponent(dorm.slug)}/branding/logo` : null,
      backgroundUrl: null
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getPublicBranding };
