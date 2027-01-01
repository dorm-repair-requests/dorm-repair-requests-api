const db = require("../config/db");

async function getDormBranding(dormId, dormSlug, fallbackName) {
  const [rows] = await db.execute(
    `SELECT brand_name, logo_file, background_file, primary_color
     FROM dorm_branding
     WHERE dorm_id = ?
     LIMIT 1`,
    [dormId]
  );
  const row = rows[0] || {};
  const logoUrl = row.logo_file
    ? `/api/dorms/${encodeURIComponent(dormSlug)}/branding/logo`
    : null;
  const backgroundUrl = null;
  const brandName = row.brand_name || fallbackName;

  return {
    brandName,
    primaryColor: row.primary_color || "#5B45F5",
    logoUrl,
    backgroundUrl
  };
}

module.exports = { getDormBranding };
