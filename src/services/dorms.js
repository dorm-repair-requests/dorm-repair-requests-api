const db = require("../config/db");

async function findActiveDormBySlug(slug, connection = db) {
  const [rows] = await connection.execute(
    `SELECT id, name, slug
     FROM dorms
     WHERE slug = ? AND status = 'active'
     LIMIT 1`,
    [slug]
  );
  return rows[0] || null;
}

module.exports = { findActiveDormBySlug };
